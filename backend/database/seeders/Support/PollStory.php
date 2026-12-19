<?php

namespace Database\Seeders\Support;

use App\Models\User;
use Carbon\CarbonImmutable;

/** The polls of the development seed, as the people in them did things, oldest first. See DevelopmentPollSeeder. */
final class PollStory
{
    private const Q = [
        'single_fixed_closed' => 'qual horário funciona melhor para o próximo papo? 🕗',
        'multiple_fixed_closed' => 'quais assuntos você quer ver no próximo encontro? 💬',
        'single_new_closed' => 'qual deve ser o prato do churrasco da comunidade? 🍖',
        'multiple_new_closed' => 'qual nome damos ao canal de avisos? 📣',
        'single_fixed_open' => 'você prefere qual formato de trabalho? 🏠',
        'multiple_fixed_open' => 'quais dias da semana você consegue participar? 📅',
        'single_new_open' => 'qual jogo online vamos jogar juntos? 🎮',
        'multiple_new_open' => 'qual tema entra na próxima trilha de estudos? 📚',
    ];

    private CarbonImmutable $day;

    /**
     * @param  array<int, User>  $members
     */
    public function __construct(private readonly User $admin, private readonly User $otherAdmin, private readonly array $members, private readonly CarbonImmutable $now) {}

    public static function questions(): array
    {
        return self::Q;
    }

    public function run(): void
    {
        $this->singleFixedClosed();
        $this->multipleFixedClosed();
        $this->singleNewClosed();
        $this->multipleNewClosed();
        $this->singleFixedOpen();
        $this->multipleFixedOpen();
        $this->singleNewOpen();
        $this->multipleNewOpen();
        $this->afterwards();
    }

    private function singleFixedClosed(): void
    {
        $this->day(40);
        $poll = $this->create('single_fixed_closed', ['18h', '19h', '20h'], false, false);
        foreach ([[0, '19h'], [1, '20h'], [2, '19h'], [3, '18h'], [4, '19h'], [5, '19h']] as $step => [$who, $label]) {
            $this->at($step * 9 + 5)->vote($who, $poll, add: [$label]);
        }
        $this->day(39);
        $this->vote(1, $poll, add: ['19h'], remove: ['20h']); // changed their mind
        $this->at(70)->vote(5, $poll, remove: ['19h']);       // withdrew the vote
        $this->day(38);
        $this->close($poll, $this->admin);
    }

    private function multipleFixedClosed(): void
    {
        $this->day(33);
        $poll = $this->create('multiple_fixed_closed', ['primeiro emprego', 'revisão de pull request', 'testes automatizados', 'acessibilidade'], true, false);
        foreach ([[0, ['revisão de pull request', 'testes automatizados']], [1, ['primeiro emprego']], [2, ['revisão de pull request', 'acessibilidade', 'testes automatizados']], [3, ['acessibilidade']], [6, ['revisão de pull request']]] as $step => [$who, $labels]) {
            $this->at($step * 11 + 8)->vote($who, $poll, add: $labels);
        }
        $this->day(32);
        $this->vote(2, $poll, remove: ['acessibilidade']); // took one of three back
        $this->day(31);
        $this->close($poll, $this->otherAdmin);
    }

    private function singleNewClosed(): void
    {
        $this->day(28);
        $poll = $this->create('single_new_closed', ['picanha', 'linguiça', 'legumes grelhados'], false, true);
        $this->script($poll, [
            ['vote', 20, 0, 'picanha'], ['suggestVote', 30, 2, 'costela'], ['vote', 40, 1, 'legumes grelhados'], ['vote', 45, 3, 'costela'],
            ['suggest', 60, 6, 'pão de alho'], ['takeBack', 70, 6, 'pão de alho'], // suggested and took it back before anyone voted
            ['day', 27], ['vote', 0, 4, 'picanha'], ['day', 26],
        ]);
        $this->close($poll, $this->admin);
    }

    private function multipleNewClosed(): void
    {
        $this->day(22);
        $poll = $this->create('multiple_new_closed', ['radar', 'quadro de avisos', 'sinal'], true, true);
        $this->at(15)->suggest(3, $poll, 'nome fora das regras');
        foreach ([[0, ['radar']], [1, ['radar', 'sinal', 'nome fora das regras']], [2, ['quadro de avisos']], [4, ['nome fora das regras', 'radar']]] as $step => [$who, $labels]) {
            $this->at(30 + $step * 8)->vote($who, $poll, add: $labels);
        }
        $this->day(21);
        $this->hide($poll, 'nome fora das regras', $this->admin); // cancels the votes it had
        $this->day(20);
        $this->close($poll, $this->admin);
    }

    private function singleFixedOpen(): void
    {
        $this->day(9);
        $poll = $this->create('single_fixed_open', ['sempre em casa', 'mais dias em casa', 'mais dias no escritório', 'sempre no escritório'], false, false);
        $choices = ['sempre em casa', 'sempre em casa', 'mais dias em casa', 'sempre em casa', 'mais dias no escritório', 'mais dias em casa', 'sempre em casa', 'sempre no escritório'];
        foreach ($choices as $who => $label) {
            $this->at($who * 6 + 4)->vote($who, $poll, add: [$label]);
        }
        $this->day(8);
        $this->vote(2, $poll, add: ['sempre em casa'], remove: ['mais dias em casa']);
        $this->at(30)->vote(4, $poll, remove: ['mais dias no escritório']);
        $this->at(50)->vote(4, $poll, add: ['mais dias no escritório']); // withdrew, then voted again
    }

    private function multipleFixedOpen(): void
    {
        $this->day(7);
        $poll = $this->create('multiple_fixed_open', ['segunda', 'terça', 'quarta', 'quinta', 'sexta'], true, false);
        foreach ([[0, ['segunda', 'quarta']], [1, ['terça', 'quinta']], [2, ['quarta']], [3, ['segunda', 'terça', 'quarta', 'quinta', 'sexta']], [5, ['sexta']], [7, ['quinta', 'sexta']]] as $step => [$who, $labels]) {
            $this->at($step * 7 + 3)->vote($who, $poll, add: $labels);
        }
        $this->day(6);
        $this->vote(3, $poll, remove: ['segunda', 'sexta']);
    }

    private function singleNewOpen(): void
    {
        $this->day(5);
        $poll = $this->create('single_new_open', ['quiz relâmpago', 'jogo de palavras', 'corrida de karts'], false, true);
        $this->script($poll, [
            ['vote', 12, 0, 'quiz relâmpago'], ['suggestVote', 25, 1, 'jogo da memória'], ['vote', 35, 4, 'jogo da memória'], ['vote', 45, 5, 'corrida de karts'],
            ['suggest', 60, 7, 'caça ao tesouro'], ['takeBack', 75, 7, 'caça ao tesouro'],
            ['day', 4], ['vote', 0, 5, 'jogo da memória', 'corrida de karts'],
        ]);
    }

    private function multipleNewOpen(): void
    {
        $this->day(3);
        $poll = $this->create('multiple_new_open', ['testes automatizados', 'cloud para iniciantes', 'design de APIs'], true, true);
        $this->at(10)->vote(0, $poll, add: ['testes automatizados', 'cloud para iniciantes']);
        $this->at(20)->suggest(2, $poll, 'segurança no dia a dia', vote: true);
        $this->at(30)->vote(1, $poll, add: ['cloud para iniciantes', 'segurança no dia a dia']);
        $this->at(40)->vote(3, $poll, add: ['design de APIs']);
        $this->at(50)->vote(4, $poll, add: ['testes automatizados', 'cloud para iniciantes', 'segurança no dia a dia']);
        $this->day(2);
        $this->vote(1, $poll, remove: ['cloud para iniciantes']);
        $this->at(300)->vote(5, $poll, add: ['testes automatizados']);
        $this->at(310)->vote(5, $poll, remove: ['testes automatizados']);
        $this->at(320)->vote(5, $poll, add: ['design de APIs']);
    }

    /** Some of them dismissed a suggestion, and someone read an open poll without signing in. */
    private function afterwards(): void
    {
        $this->day(1);
        $open = $this->slugs[self::Q['multiple_new_open']];
        $this->as(0)->post('/me/preferences/poll-suggestions/dismiss', ['poll_id' => $this->ids[$open]]);
        LocalBrowser::anonymous()->get('/polls/'.$open);
        LocalBrowser::anonymous('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 gdev-dev-seed')->get('/polls/'.$this->slugs[self::Q['single_new_open']]);
    }

    // ---- what a person does -------------------------------------------------------------------------------------

    /** @var array<string, string> question => slug */
    private array $slugs = [];

    /** @var array<string, string> slug => poll id */
    private array $ids = [];

    /** @var array<string, array<string, string>> slug => label => option id */
    private array $options = [];

    private function create(string $kind, array $options, bool $multiple, bool $newOptions): string
    {
        $question = self::Q[$kind];
        $poll = LocalBrowser::as($this->admin)->post('/polls', ['question' => $question, 'options' => $options, 'allow_multiple' => $multiple, 'allow_new_options' => $newOptions])['poll'];
        $this->slugs[$question] = $poll['slug'];
        $this->ids[$poll['slug']] = $poll['id'];
        foreach ($poll['options'] as $option) {
            $this->options[$poll['slug']][$option['label']] = $option['id'];
        }

        return $poll['slug'];
    }

    /** @param list<string> $add @param list<string> $remove */
    private function vote(int $who, string $slug, array $add = [], array $remove = []): void
    {
        $this->as($who)->post("/polls/{$slug}/responses", [
            'added_options' => array_map(fn (string $label): string => $this->option($slug, $label), $add),
            'removed_options' => array_map(fn (string $label): string => $this->option($slug, $label), $remove),
        ]);
    }

    private function suggest(int $who, string $slug, string $label, bool $vote = false): void
    {
        $this->options[$slug][$label] = $this->as($who)->post("/polls/{$slug}/options", ['label' => $label])['option']['id'];
        if ($vote) {
            $this->vote($who, $slug, add: [$label]);
        }
    }

    /**
     * Plays a list of steps on a poll: [action, minute (days ago for "day"), who, label, label to drop].
     *
     * @param  list<array{0: string, 1: int, 2?: int, 3?: string, 4?: string}>  $steps
     */
    private function script(string $slug, array $steps): void
    {
        foreach ($steps as $step) {
            [$action, $when, $who, $label, $drop] = $step + [null, null, null, null, null];
            $action === 'day' ? $this->day($when) : $this->at($when);
            match ($action) {
                'vote' => $this->vote($who, $slug, add: [$label], remove: $drop === null ? [] : [$drop]),
                'suggest' => $this->suggest($who, $slug, $label),
                'suggestVote' => $this->suggest($who, $slug, $label, vote: true),
                'takeBack' => $this->removeOwnOption($who, $slug, $label),
                'day' => null,
            };
        }
    }

    private function removeOwnOption(int $who, string $slug, string $label): void
    {
        $this->as($who)->delete("/polls/{$slug}/options/".$this->option($slug, $label));
    }

    private function hide(string $slug, string $label, User $admin): void
    {
        LocalBrowser::as($admin)->post("/polls/{$slug}/options/".$this->option($slug, $label).'/hide');
    }

    private function close(string $slug, User $admin): void
    {
        LocalBrowser::as($admin)->post("/polls/{$slug}/close");
    }

    private function option(string $slug, string $label): string
    {
        return $this->options[$slug][$label] ?? throw new \RuntimeException("Option \"{$label}\" is not in {$slug}.");
    }

    private function as(int $who): LocalBrowser
    {
        return LocalBrowser::as($this->members[$who]);
    }

    /** The clock at 10:00 of that many days ago. */
    private function day(int $daysAgo): self
    {
        $this->day = $this->now->subDays($daysAgo)->setTime(10, 0);
        Clock::at($this->day);

        return $this;
    }

    /** The clock that many minutes after the day set. */
    private function at(int $minutes): self
    {
        Clock::at($this->day->addMinutes($minutes));

        return $this;
    }
}
