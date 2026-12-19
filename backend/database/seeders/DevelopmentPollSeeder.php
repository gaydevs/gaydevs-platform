<?php

namespace Database\Seeders;

use App\Enums\MemberType;
use App\Models\Poll;
use App\Models\User;
use App\Services\PollSlugger;
use Carbon\CarbonImmutable;
use Database\Seeders\Concerns\RefusesOutsideLocal;
use Database\Seeders\Support\Clock;
use Database\Seeders\Support\LocalBrowser;
use Database\Seeders\Support\PollStory;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Fictitious polls for local QA, made the way people make them: administrators create and close polls and hide
 * options, members vote, change or withdraw their votes and suggest options, all through the application's own
 * routes (so votes, cancellations, reasons and dates are what the system records), moving the clock back to when
 * each thing "happened". One of each kind, open and closed: single or multiple choice, with the options fixed or open
 * to suggestions. One more, closed, has the votes without a member that old polls kept. Texts are made up (no
 * production data). Running again replaces the polls with these questions and keeps any other.
 */
class DevelopmentPollSeeder extends Seeder
{
    use RefusesOutsideLocal;

    private const LEGACY_QUESTION = 'qual linguagem de programação você mais usa? 💻';

    public function run(): void
    {
        $this->refuseOutsideLocal();
        LocalBrowser::withCheapHashing(fn () => $this->seed());
    }

    private function seed(): void
    {

        $admins = User::query()->where('member_type', MemberType::ADMIN)->where('status', User::STATUS_ACTIVE)->orderBy('created_at')->orderBy('email')->get();
        $members = User::query()->where('member_type', MemberType::MEMBER)->where('status', User::STATUS_ACTIVE)->orderBy('email')->limit(10)->get()->values();
        if ($admins->isEmpty()) {
            throw new RuntimeException('DevelopmentPollSeeder needs an administrator: run DevelopmentUserSeeder first.');
        }
        if ($members->count() < 8) {
            throw new RuntimeException('DevelopmentPollSeeder needs at least 8 active members: run DevelopmentUserSeeder first.');
        }
        $now = CarbonImmutable::now();

        DB::transaction(fn () => Poll::query()->whereIn('question', [...array_values(PollStory::questions()), self::LEGACY_QUESTION])->delete());
        $this->legacy($admins->first(), $now);

        // Chronological, so every browser's session is older than what it does.
        $story = new PollStory($admins->first(), $admins->get(1) ?? $admins->first(), $members->all(), $now);
        $story->run();
        Clock::at(null);
    }

    /** Votes kept from before voters were identified: no member, and a start date. Written as the old data was. */
    private function legacy(User $admin, CarbonImmutable $now): void
    {
        $poll = new Poll([
            'created_by_user_id' => $admin->id, 'question' => self::LEGACY_QUESTION,
            'started_at' => $now->subDays(90), 'started_on' => $now->subDays(90)->toDateString(), 'allow_multiple' => false, 'allow_new_options' => false,
            'closed_at' => $now->subDays(88), 'closed_by_user_id' => $admin->id,
        ]);
        // As CreatePoll does: a poll made by hand may already hold the base slug.
        $poll->slug = app(PollSlugger::class)->uniqueFor($poll);
        $poll->forceFill(['created_at' => $now->subDays(90), 'updated_at' => $now->subDays(88)])->save();
        $options = [];
        foreach (['PHP', 'JavaScript', 'Python', 'Go'] as $label) {
            $option = $poll->options()->make(['label' => $label, 'created_by_user_id' => $admin->id]);
            $option->forceFill(['created_at' => $now->subDays(90), 'updated_at' => $now->subDays(90)])->save();
            $options[] = $option;
        }
        foreach ([0 => 5, 1 => 7, 2 => 4, 3 => 1] as $index => $count) {
            for ($i = 0; $i < $count; $i++) {
                $vote = $poll->votes()->make(['poll_option_id' => $options[$index]->id, 'user_id' => null, 'status' => 'active']);
                $vote->forceFill(['created_at' => $now->subDays(89)->addMinutes($index * 10 + $i), 'updated_at' => $now->subDays(89)->addMinutes($index * 10 + $i)])->save();
            }
        }
    }
}
