<?php

namespace App\Services;

use App\Models\Applicant;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use libphonenumber\NumberParseException;
use libphonenumber\PhoneNumberFormat;
use libphonenumber\PhoneNumberUtil;

class ApplicationData
{
    public const STEPS = ['identification', 'birth_date', 'whatsapp', 'profiles', 'origin', 'collaboration', 'terms', 'ready', 'submitted'];

    // Steps saved by PATCH /applications/steps/{step}; 'ready' and 'submitted' are not editable.
    public const EDITABLE_STEPS = ['identification', 'birth_date', 'whatsapp', 'profiles', 'origin', 'collaboration', 'terms'];

    public const ADULT_AGE = 18;

    private const MAX_AGE = 120;

    public function __construct(private ApplicationProfileUrl $urls, private ApplicationTerms $terms) {}

    public function identification(array $data): array
    {
        return Validator::make($data, [
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
        ])->validate();
    }

    // A real date, not in the future, of someone at most 120 years old. Minors are accepted here and stopped by the step.
    public function birthDate(array $data): array
    {
        $today = CarbonImmutable::today();

        return Validator::make($data, [
            'birth_date' => ['required', 'string', 'date_format:Y-m-d', 'before_or_equal:'.$today->toDateString(),
                'after:'.$today->subYearsNoOverflow(self::MAX_AGE + 1)->toDateString()],
        ], [
            'birth_date.required' => 'Informe sua data de nascimento.',
            'birth_date.*' => 'Informe uma data de nascimento válida.',
        ])->validate();
    }

    // Whole years completed today, in APP_TIMEZONE. Someone born on February 29 completes a year on March 1 in common years.
    public function age(CarbonInterface|string|null $birthDate): ?int
    {
        if ($birthDate === null) {
            return null;
        }
        $born = $birthDate instanceof CarbonInterface
            ? CarbonImmutable::parse($birthDate->format('Y-m-d'))
            : CarbonImmutable::createFromFormat('!Y-m-d', $birthDate);

        return (int) $born->diffInYears(CarbonImmutable::today());
    }

    // Latest birth date of someone already 18 today. Without overflow, February 29 minus 18 years is February 28.
    public function minorBirthCutoff(): CarbonImmutable
    {
        return CarbonImmutable::today()->subYearsNoOverflow(self::ADULT_AGE);
    }

    // The same cutoff as the admin's "menores de 18" tab, so the mark and the tab never disagree.
    public function isMinor(Applicant $applicant): bool
    {
        return $applicant->birth_date !== null && $applicant->birth_date->toDateString() > $this->minorBirthCutoff()->toDateString();
    }

    // The WhatsApp number added to the groups has its own step.
    public function whatsapp(array $data): array
    {
        $values = Validator::make($data, [
            'whatsapp' => ['required', 'string', 'max:40'],
        ])->validate();
        // libphonenumber (Google's numbering metadata) validates per country; numbers without "+" are Brazilian.
        $phone = trim($values['whatsapp']);
        if (! preg_match('/^\+?[0-9 ().-]+$/D', $phone)) {
            throw ValidationException::withMessages(['whatsapp' => 'Informe um telefone com DDD ou código internacional.']);
        }
        $util = PhoneNumberUtil::getInstance();
        try {
            $number = $util->parse($phone, 'BR');
        } catch (NumberParseException) {
            throw ValidationException::withMessages(['whatsapp' => 'Informe um telefone válido.']);
        }
        if (! $util->isValidNumber($number)) {
            throw ValidationException::withMessages(['whatsapp' => 'Informe um telefone válido.']);
        }
        $values['whatsapp'] = $util->format($number, PhoneNumberFormat::E164);

        return $values;
    }

    public function profiles(array $data): array
    {
        $values = Validator::make($data, [
            'linkedin' => ['required', 'string', 'max:2048'],
            'github' => ['nullable', 'string', 'max:2048'],
            'instagram' => ['nullable', 'string', 'max:2048'],
            'github_skip_confirmed' => ['sometimes', 'boolean'],
        ])->validate();
        $result = [];
        foreach (['linkedin', 'github', 'instagram'] as $network) {
            $result[$network] = $this->urls->normalize($network, $values[$network] ?? null);
        }
        if ($result['linkedin'] === null) {
            throw ValidationException::withMessages(['linkedin' => 'LinkedIn é obrigatório.']);
        }
        if ($result['github'] === null && ! ($values['github_skip_confirmed'] ?? false)) {
            throw ValidationException::withMessages(['github' => 'Confirme que deseja continuar sem GitHub.']);
        }

        return $result;
    }

    public function origin(array $data): array
    {
        return Validator::make($data, [
            'referral_source' => ['required', 'string', 'max:255'],
        ])->validate();
    }

    // Optional areas and free text (none means no interest); both area answers are always recorded.
    public function collaboration(array $data): array
    {
        $values = Validator::make($data, [
            'collaboration_community' => ['required', 'boolean'],
            'collaboration_platform' => ['required', 'boolean'],
            'collaboration_other' => ['nullable', 'string', 'max:500'],
        ])->validate();
        $values['collaboration_other'] = filled($values['collaboration_other'] ?? null) ? trim($values['collaboration_other']) : null;
        $values['collaboration_interest'] = (bool) $values['collaboration_community'] || (bool) $values['collaboration_platform']
            || $values['collaboration_other'] !== null;

        return $values;
    }

    public function validateSubmission(Applicant $applicant): void
    {
        if ($applicant->current_step !== 'ready') {
            throw ValidationException::withMessages(['step' => 'Conclua todas as etapas.']);
        }
        $values = $this->fields($applicant);
        $this->identification($values);
        $this->birthDate($values);
        if ($this->isMinor($applicant)) {
            throw ValidationException::withMessages(['birth_date' => 'Candidaturas de menores de 18 anos não podem ser enviadas.']);
        }
        $this->whatsapp($values);
        $this->profiles($values);
        $this->origin($values);
        $this->collaboration($values);
        $this->terms->ensureCurrent($applicant);
    }

    public function fields(Applicant $a): array
    {
        return [
            'email' => $a->email, 'first_name' => $a->first_name, 'last_name' => $a->last_name,
            'birth_date' => $a->birth_date?->format('Y-m-d'),
            'whatsapp' => $a->whatsapp, 'linkedin' => $a->linkedin, 'github' => $a->github,
            'instagram' => $a->instagram, 'referral_source' => $a->referral_source,
            'collaboration_interest' => $a->collaboration_interest,
            'collaboration_community' => $a->collaboration_community,
            'collaboration_platform' => $a->collaboration_platform,
            'collaboration_other' => $a->collaboration_other,
            'github_skip_confirmed' => $a->github_skip_confirmed_at !== null,
        ];
    }
}
