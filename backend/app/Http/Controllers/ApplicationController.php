<?php

namespace App\Http\Controllers;

use App\Enums\ApplicantStatus;
use App\Models\Applicant;
use App\Services\ApplicantLifecycle;
use App\Services\ApplicantSessions;
use App\Services\ApplicationAvailability;
use App\Services\ApplicationData;
use App\Services\ApplicationNotifications;
use App\Services\ApplicationTerms;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ApplicationController extends Controller
{
    // The wizard reloads the application on a 409, so the messages say what the screen shows now.
    private const STALE = 'A candidatura mudou em outra aba ou dispositivo. Esta tela agora mostra a versão atual.';

    private const OTHER_APPLICATION = 'Esta aba mostrava outra candidatura. Agora ela mostra a do último e-mail confirmado neste navegador.';

    public function __construct(private ApplicationData $data, private ApplicationTerms $terms,
        private ApplicantLifecycle $lifecycle, private ApplicantSessions $sessions,
        private ApplicationAvailability $availability) {}

    public function config(): Response
    {
        try {
            $this->availability->ensure();
        } catch (HttpException) {
            return response()->json(['enabled' => false]);
        }

        return response()->json([
            'enabled' => true,
            'sitekey' => config('applications.turnstile.sitekey'),
            'action' => config('applications.turnstile.action'),
            'cooldown' => (int) config('applications.limits.cooldown'),
        ]);
    }

    public function terms(): Response
    {
        return response()->json($this->terms->publicData())->header('Cache-Control', 'no-store, private');
    }

    public function step(Request $request, string $step): Response
    {
        $this->availability->ensure();
        $applicant = $request->attributes->get('applicant');
        $index = array_search($step, ApplicationData::STEPS, true);
        abort_if(! in_array($step, ApplicationData::EDITABLE_STEPS, true), 404);
        $this->ensureShown($request, $applicant);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:0']])['revision'];
        $acceptances = $request->input('consents', []);
        if (! is_array($acceptances)) {
            throw ValidationException::withMessages(['consents' => 'Informe os aceites.']);
        }
        $this->ensureStep($applicant, $index, $revision);
        if ($step !== 'terms' && ! $applicant->consents()->where('consent_key', 'personal_data')->where('version', $this->terms->versionFor('personal_data'))->exists()) {
            throw ValidationException::withMessages(['consents' => 'Confirme o aviso de privacidade antes de continuar.']);
        }
        $values = match ($step) {
            'identification' => $this->data->identification($request->only(['first_name', 'last_name'])),
            'birth_date' => $this->data->birthDate($request->only(['birth_date'])),
            'whatsapp' => $this->data->whatsapp($request->only(['whatsapp'])),
            'profiles' => $this->data->profiles($request->only(['linkedin', 'github', 'instagram', 'github_skip_confirmed'])),
            'origin' => $this->data->origin($request->only(['referral_source'])),
            'collaboration' => $this->data->collaboration($request->only(['collaboration_community', 'collaboration_platform', 'collaboration_other'])),
            'terms' => [],
        };
        $acceptedKeys = [];
        $signals = [];
        if ($step === 'profiles') {
            // Only the format of the links is checked; the administrator confirms the profiles by hand.
            $values['github_skip_confirmed_at'] = $values['github'] === null ? now() : null;
        } elseif ($step === 'terms') {
            $acceptedKeys = ApplicationTerms::TERMS_STEP_CONSENTS;
            $this->terms->validateAcceptance($acceptances, $acceptedKeys);
            // The group rules and the progressive proposal open from their checks: whether each was opened and how far it was read.
            $signals = $request->validate([
                'opened_documents' => ['sometimes', 'array:values,sfw,nsfw'],
                'opened_documents.*' => ['string', 'max:64'],
                'scrolled_documents' => ['sometimes', 'array:values,sfw,nsfw'],
                'scrolled_documents.*' => ['integer', 'min:0', 'max:100'],
            ]);
        }
        $current = $this->lifecycle->withEmailLock($applicant->email, fn () => DB::transaction(function () use ($request, $applicant, $index, $step, $revision, $values, $acceptedKeys, $signals): Applicant {
            $current = Applicant::query()->lockForUpdate()->findOrFail($applicant->id);
            $this->sessions->assertCurrent($request, $current);
            $this->ensureStep($current, $index, $revision);
            if ($step === 'birth_date') {
                // A minor's date is locked: changing it would just get around the block. Typos go through the admin.
                if ($this->data->isMinor($current)) {
                    throw ValidationException::withMessages(['birth_date' => 'A data de nascimento não pode ser alterada. Fale com a administração pelo WhatsApp.']);
                }
                if ($this->data->age($values['birth_date']) < ApplicationData::ADULT_AGE) {
                    // Minors stop here: the date is kept and the application waits until they turn 18.
                    $current->forceFill([...$values, 'current_step' => $step, 'revision' => $current->revision + 1])->save();
                    $current->events()->create([
                        'event_key' => 'minor:'.$current->revision,
                        'event_type' => 'minor_blocked',
                        'step' => $step,
                        'occurred_at' => now(),
                    ]);

                    return $current;
                }
            }
            $next = max((int) array_search($current->current_step, ApplicationData::STEPS, true), $index + 1);
            $current->forceFill([...$values, 'current_step' => ApplicationData::STEPS[$next], 'revision' => $current->revision + 1])->save();
            $this->terms->record($current, $acceptedKeys, $signals['opened_documents'] ?? [], $signals['scrolled_documents'] ?? null);
            $current->events()->create([
                'event_key' => 'step:'.$step.':'.$current->revision,
                'event_type' => 'step_completed',
                'step' => $step,
                'occurred_at' => now(),
            ]);

            return $current;
        }, 3));

        return response()->json([
            'status' => $current->status->value,
            'current_step' => $current->current_step,
            'revision' => $current->revision,
            'fields' => $this->data->fields($current),
            'minor' => $this->data->isMinor($current),
        ]);
    }

    public function submit(Request $request, ApplicationNotifications $notifications): Response
    {
        $this->availability->ensure();
        $applicant = $request->attributes->get('applicant');
        $this->ensureShown($request, $applicant);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:0']])['revision'];
        $current = $this->lifecycle->submit($applicant, $revision,
            fn (Applicant $a) => $this->data->validateSubmission($a),
            fn (Applicant $a) => $notifications->enqueue($a),
            fn (Applicant $a) => $this->sessions->assertCurrent($request, $a));

        return response()->json([
            'status' => $current->status->value,
            'current_step' => $current->current_step,
            'revision' => $current->revision,
            'whatsapp_url' => $this->availability->whatsapp(),
        ]);
    }

    /**
     * The session cookie is shared by every tab, so it may already belong to an application signed in elsewhere.
     * The tab names the application it shows; acting on another one would save or submit what the tab never showed.
     */
    private function ensureShown(Request $request, Applicant $applicant): void
    {
        if ($request->input('application_id') !== $applicant->id) {
            throw new ConflictHttpException(self::OTHER_APPLICATION);
        }
    }

    private function ensureStep(Applicant $applicant, int $index, int $revision): void
    {
        $current = array_search($applicant->current_step, ApplicationData::STEPS, true);
        if ($applicant->status !== ApplicantStatus::Draft || $applicant->revision !== $revision || $current === false || $index > $current) {
            throw new ConflictHttpException(self::STALE);
        }
    }
}
