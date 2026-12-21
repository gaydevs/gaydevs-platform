<?php

namespace App\Http\Controllers;

use App\Enums\ApplicantStatus;
use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\TermsDocumentVersion;
use App\Models\User;
use App\Services\ApplicantLifecycle;
use App\Services\ApplicationData;
use App\Services\ApplicationTerms;
use App\Services\AuthenticatedSessionManager;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

class AdminApplicationController extends Controller
{
    public function __construct(private ApplicantLifecycle $lifecycle, private ApplicationData $data, private ApplicationTerms $terms, private AuthenticatedSessionManager $sessions) {}

    /**
     * Admin tabs: one per main status (draft = e-mail confirmed and still filling in the form, "em andamento"),
     * "minors" for drafts stopped at the birth date for being under 18 (out of "em andamento"),
     * and "others" for every remaining status (code requested but not confirmed, restarted, rate limited).
     */
    private const MAIN_TABS = ['pending', 'draft', 'approved', 'rejected'];

    private const MINORS = 'minors';

    private const OTHERS = 'others';

    private const PAGE_SIZE = 10;

    public function index(Request $request): Response
    {
        $tabs = [...self::MAIN_TABS, self::MINORS, self::OTHERS];
        $input = $request->validate([
            'status' => ['nullable', Rule::in($tabs)],
            // Lazy loading asks page by page; the live refresh asks once for everything already on screen.
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $status = $input['status'] ?? 'pending';
        // Computed from the birth date on every request: whoever turns 18 goes back to "em andamento" on their own.
        $cutoff = $this->data->minorBirthCutoff()->toDateString();
        $minors = fn ($q) => $q->where('status', ApplicantStatus::Draft)->where('birth_date', '>', $cutoff);
        $query = Applicant::query()->with('reviewer:id,name');
        match ($status) {
            self::OTHERS => $query->whereNotIn('status', self::MAIN_TABS),
            self::MINORS => $minors($query),
            'draft' => $query->where('status', $status)->where(fn ($q) => $q->whereNull('birth_date')->orWhere('birth_date', '<=', $cutoff)),
            default => $query->where('status', $status),
        };
        // Queue: oldest first. In progress (minors included): most recently active first. Decided: most recent decision first. Others: newest first.
        match ($status) {
            'pending' => $query->orderBy('submitted_at')->orderBy('id'),
            'draft', self::MINORS => $query->orderByDesc('updated_at')->orderBy('id'),
            self::OTHERS => $query->orderByDesc('created_at')->orderBy('id'),
            default => $query->orderByDesc('reviewed_at')->orderBy('id'),
        };
        $page = $query->paginate((int) ($input['per_page'] ?? self::PAGE_SIZE));
        $page->through(fn (Applicant $a) => [
            'id' => $a->id, 'first_name' => $a->first_name, 'last_name' => $a->last_name, 'status' => $a->status->value,
            // A draft may have no name yet; the confirmed e-mail identifies it.
            'email' => $a->email,
            'current_step' => $a->current_step,
            'email_verified_at' => $a->email_verified_at?->toIso8601String(),
            'created_at' => $a->created_at?->toIso8601String(),
            'updated_at' => $a->updated_at?->toIso8601String(),
            'submitted_at' => $a->submitted_at?->toIso8601String(),
            'reviewed_at' => $a->reviewed_at?->toIso8601String(),
            'reviewed_by_name' => $a->reviewer?->name,
            // Shown on the queue card, so the admin can triage without opening each application.
            'referral_source' => $a->referral_source, 'collaboration_interest' => (bool) $a->collaboration_interest,
            // Only the mark goes to the list; the date itself is on the detail.
            'minor' => $this->data->isMinor($a),
        ]);
        $counts = Applicant::query()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');
        $minorCount = $minors(Applicant::query())->count();

        return response()->json([
            ...$page->toArray(),
            'status' => $status,
            'counts' => [
                'pending' => (int) ($counts['pending'] ?? 0),
                'draft' => (int) ($counts['draft'] ?? 0) - $minorCount,
                self::MINORS => $minorCount,
                'approved' => (int) ($counts['approved'] ?? 0),
                'rejected' => (int) ($counts['rejected'] ?? 0),
                self::OTHERS => (int) $counts->except(self::MAIN_TABS)->sum(),
            ],
        ]);
    }

    public function show(string $id): Response
    {
        return response()->json($this->detail($this->find($id)));
    }

    public function notes(Request $request, string $id): Response
    {
        $data = $request->validate(['admin_notes' => ['present', 'nullable', 'string', 'max:10000'], 'revision' => ['required', 'integer', 'min:0']]);
        $applicant = $this->find($id);
        $credentialValid = $this->sessions->credentialCheck($request);
        $current = $this->lifecycle->withEmailLock($applicant->email, fn () => DB::transaction(function () use ($request, $id, $data, $credentialValid): Applicant {
            $current = Applicant::query()->lockForUpdate()->findOrFail($id);
            $actor = User::query()->lockForUpdate()->find($request->user()->id);
            abort_unless($actor?->status === User::STATUS_ACTIVE && $actor->member_type === MemberType::ADMIN && $credentialValid($actor), 403);
            if ($current->status !== ApplicantStatus::Pending || $current->revision !== (int) $data['revision']) {
                throw new ConflictHttpException('Candidatura alterada. Atualize a página.');
            }
            $current->forceFill(['admin_notes' => $data['admin_notes'], 'revision' => $current->revision + 1])->save();
            $current->events()->create(['event_key' => 'notes:'.$current->revision, 'event_type' => 'notes_updated', 'occurred_at' => now(), 'actor_user_id' => $actor->id]);

            return $current;
        }, 3));

        return response()->json($this->detail($current));
    }

    public function approve(Request $request, string $id): Response
    {
        $a = $this->find($id);
        $member = $this->lifecycle->approve($a, $request->user(), $this->sessions->credentialCheck($request));

        return response()->json(['status' => 'approved', 'user_id' => $member->id]);
    }

    public function reject(Request $request, string $id): Response
    {
        $a = $this->lifecycle->reject($this->find($id), $request->user(), $this->sessions->credentialCheck($request));

        return response()->json(['status' => $a->status->value]);
    }

    private function find(string $id): Applicant
    {
        // Every status opens; anything but pending is read-only (approving, rejecting and notes require pending).
        return Applicant::query()->findOrFail($id);
    }

    private function detail(Applicant $a): array
    {
        $consents = $a->consents()->orderBy('accepted_at')
            ->get(['consent_key', 'version', 'terms_version_id', 'accepted_at', 'document_version', 'document_opened', 'document_max_scroll_percent']);
        // The exact version each acceptance points to; older rows without it fall back to the current text.
        $accepted = TermsDocumentVersion::query()->whereIn('id', $consents->pluck('terms_version_id')->filter())->get()->keyBy('id');

        return [
            'id' => $a->id, 'status' => $a->status->value, 'revision' => $a->revision,
            'fields' => $this->data->fields($a),
            'whatsapp_url' => $a->whatsapp ? 'https://wa.me/'.ltrim($a->whatsapp, '+') : null,
            // Each acceptance with the text the candidate agreed to, so the admin reads it instead of an internal key.
            // label: what the candidate checked; text: the full statement. accepted_at in ISO 8601 with offset, like the other dates.
            'consents' => $consents->map(function ($consent) use ($accepted): array {
                $body = $accepted[$consent->terms_version_id]?->body ?? $this->terms->current($consent->consent_key)->body;

                return [
                    ...collect($consent->toArray())->except('terms_version_id')->all(),
                    'accepted_at' => $consent->accepted_at?->toIso8601String(),
                    'label' => $body['label'] ?? null, 'text' => $body['text'] ?? null,
                ];
            }),
            // What happened to the application, for the record (step_completed is left out: one per form step).
            'events' => $a->events()->with('actor:id,name')->where('event_type', '!=', 'step_completed')
                ->orderBy('occurred_at')->orderBy('id')->get(['event_type', 'step', 'occurred_at', 'actor_user_id'])
                ->map(fn ($event): array => [
                    'type' => $event->event_type, 'step' => $event->step,
                    'occurred_at' => $event->occurred_at?->toIso8601String(), 'actor_name' => $event->actor?->name,
                ]),
            'admin_notes' => $a->admin_notes,
            'current_step' => $a->current_step,
            'email_verified_at' => $a->email_verified_at?->toIso8601String(),
            'created_at' => $a->created_at?->toIso8601String(),
            'submitted_at' => $a->submitted_at?->toIso8601String(),
            'reviewed_at' => $a->reviewed_at?->toIso8601String(),
            'reviewed_by' => $a->reviewed_by,
            'reviewed_by_name' => $a->reviewer?->name,
            // The member this application became, so the admin can go from one to the other.
            'member_id' => $a->member()->value('id'),
            'notification_status' => DB::table('application_notifications')->where('applicant_id', $a->id)->value('status'),
        ];
    }
}
