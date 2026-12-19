<?php

namespace Database\Seeders;

use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\User;
use Database\Seeders\Concerns\RefusesOutsideLocal;
use Illuminate\Database\Seeder;
use RuntimeException;

/**
 * Local administrators, defined in the untracked .env (DEVELOPMENT_ADMIN_EMAILS / DEVELOPMENT_ADMIN_NAMES), so
 * that no personal data lives in the repository. Without them there is no administrator to sign in as.
 */
class DevelopmentAdminSeeder extends Seeder
{
    use RefusesOutsideLocal;

    public function run(): void
    {
        $this->refuseOutsideLocal();

        $emails = $this->list((string) config('development.admin_emails'));
        $names = $this->list((string) config('development.admin_names'));
        if ($emails === []) {
            $this->command?->warn('DEVELOPMENT_ADMIN_EMAILS is empty: no administrator was created. Set it in backend/.env and seed again.');

            return;
        }

        foreach ($emails as $index => $email) {
            $email = Applicant::normalizeEmail($email);
            if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
                throw new RuntimeException('DEVELOPMENT_ADMIN_EMAILS has an invalid e-mail at position '.($index + 1).'.');
            }
            User::query()->updateOrCreate(
                ['email' => $email],
                ['name' => $names[$index] ?? 'Admin Dev '.($index + 1), 'status' => User::STATUS_ACTIVE, 'member_type' => MemberType::ADMIN],
            );
        }
    }

    /** @return list<string> */
    private function list(string $value): array
    {
        return array_values(array_filter(array_map('trim', explode(',', $value)), fn (string $item): bool => $item !== ''));
    }
}
