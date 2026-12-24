<?php

namespace App\Services;

use App\Mail\ApplicationSubmittedMail;
use App\Models\Applicant;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class ApplicationNotifications
{
    // Applications counted in one daily e-mail; any remainder goes in the next run.
    private const BATCH_LIMIT = 200;

    public function __construct(private ApplicationRateLimiter $limits, private EmailSender $sender) {}

    // Invoked only inside submission transaction.
    public function enqueue(Applicant $applicant): void
    {
        DB::table('application_notifications')->insert([
            'applicant_id' => $applicant->id,
            'status' => 'pending',
            'available_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function process(): int
    {
        $recipient = config('mail.from.address');
        $base = rtrim((string) config('app.frontend_url'), '/');
        if (! filter_var($recipient, FILTER_VALIDATE_EMAIL)
            || ! ApplicationAvailability::frontendUrlConfigured($base)
            || ! ApplicationAvailability::mailDelivers()) {
            Log::channel('operational')->error('applications.notification_configuration_invalid');

            return 0;
        }

        return Cache::lock('application:notification-worker', 120)->get(function () use ($recipient, $base): int {
            $now = now();
            $dueAt = $now->copy()->startOfDay()->setTime(9, 0);
            if ($now->lt($dueAt)) {
                return 0;
            }

            // A crashed process may already have delivered the message.
            DB::table('application_notifications')->where('status', 'sending')
                ->where('claimed_at', '<', now()->subMinutes(15))
                ->update(['status' => 'unknown', 'updated_at' => now()]);
            if (DB::table('application_notifications')->where('sent_at', '>=', $dueAt)->exists()) {
                return 0;
            }
            $ids = DB::table('application_notifications')->where('status', 'pending')
                ->where('available_at', '<=', now())->orderBy('available_at')->limit(self::BATCH_LIMIT)->pluck('applicant_id');
            if ($ids->isEmpty()) {
                return 0;
            }
            try {
                // One e-mail for the whole batch, so a single reservation.
                $this->limits->mail();
            } catch (Throwable) {
                // Quota refusal is not a delivery attempt: rows stay pending, untouched, for the next run.
                Log::channel('operational')->error('applications.notification_deferred_by_quota', ['pending' => $ids->count()]);

                return 0;
            }
            DB::table('application_notifications')->whereIn('applicant_id', $ids)->where('status', 'pending')
                ->update(['status' => 'sending', 'claimed_at' => now(), 'updated_at' => now(), 'attempts' => DB::raw('attempts + 1')]);
            $claimed = DB::table('application_notifications')->whereIn('applicant_id', $ids)->where('status', 'sending')
                ->orderBy('available_at')->pluck('applicant_id');
            if ($claimed->isEmpty()) {
                return 0;
            }
            try {
                $this->sender->sendReserved($recipient, new ApplicationSubmittedMail($claimed->count(), self::queueUrl($base)));
            } catch (Throwable) {
                DB::table('application_notifications')->whereIn('applicant_id', $claimed)->where('status', 'sending')
                    ->update(['status' => 'unknown', 'updated_at' => now()]);
                Log::channel('operational')->error('applications.notification_delivery_unknown');

                return 0;
            }
            DB::table('application_notifications')->whereIn('applicant_id', $claimed)->where('status', 'sending')
                ->update(['status' => 'sent', 'sent_at' => now(), 'updated_at' => now()]);

            return $claimed->count();
        }) ?? 0;
    }

    /** The review queue under the platform path; a query or fragment in the base stays after it, not around it. */
    private static function queueUrl(string $base): string
    {
        $cut = strcspn($base, '?#');

        return rtrim(substr($base, 0, $cut), '/').'/applicants'.substr($base, $cut);
    }
}
