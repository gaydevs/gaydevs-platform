<?php

namespace Database\Seeders;

use App\Enums\MemberType;
use App\Models\User;
use Database\Seeders\Concerns\RefusesOutsideLocal;
use Illuminate\Database\Seeder;

class DevelopmentUserSeeder extends Seeder
{
    use RefusesOutsideLocal;

    /** @var array<int, array{name: string, email: string, status: string, member_type?: MemberType}> */
    private const USERS = [
        [
            'name' => 'Alex Monteiro',
            'email' => 'alex.dev@frontend.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Bruno Santos',
            'email' => 'bruno.backend@backend.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Caio Oliveira',
            'email' => 'caio.inativo@qa.test',
            'status' => User::STATUS_INACTIVE,
        ],
        [
            'name' => 'Daniel Ferreira',
            'email' => 'daniel.cloud@cloud.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Eduardo Lima',
            'email' => 'edu.mobile@mobile.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Felipe Costa',
            'email' => 'felipe.dados@dados.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Gabriel Rocha',
            'email' => 'gabriel.sec@seguranca.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Henrique Alves',
            'email' => 'henrique.produto@produto.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Igor Martins',
            'email' => 'igor.design@design.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'João Ribeiro',
            'email' => 'joao.devops@devops.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Kaique Barros',
            'email' => 'kaique.mobile@games.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Leonardo Nunes',
            'email' => 'leonardo.front@web.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Murilo Cardoso',
            'email' => 'murilo.dados@ia.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Nicolas Prado',
            'email' => 'nicolas.infra@redes.test',
            'status' => User::STATUS_ACTIVE,
        ],
        [
            'name' => 'Otávio Freitas',
            'email' => 'otavio.inativo@legado.test',
            'status' => User::STATUS_INACTIVE,
        ],
        [
            'name' => 'Pedro Lopes',
            'email' => 'pedro.sec@appsec.test',
            'status' => User::STATUS_ACTIVE,
        ],
        // Fixed administrators of the fictitious base (one of them not active); the personal ones come from the .env
        // (DevelopmentAdminSeeder). All example names are men's.
        [
            'name' => 'Marcelo Duarte',
            'email' => 'marcelo.admin@admin.test',
            'status' => User::STATUS_ACTIVE,
            'member_type' => MemberType::ADMIN,
        ],
        [
            'name' => 'Ricardo Almeida',
            'email' => 'ricardo.admin@gestao.test',
            'status' => User::STATUS_ACTIVE,
            'member_type' => MemberType::ADMIN,
        ],
        [
            'name' => 'Sérgio Tavares',
            'email' => 'sergio.admin@comunidade.test',
            'status' => User::STATUS_INACTIVE,
            'member_type' => MemberType::ADMIN,
        ],
    ];

    public function run(): void
    {
        $this->refuseOutsideLocal();
        if (! config('development.seed_enabled')) {
            return;
        }

        foreach (self::USERS as $user) {
            User::query()->updateOrCreate(
                ['email' => $user['email']],
                ['name' => $user['name'], 'status' => $user['status'], 'member_type' => $user['member_type'] ?? MemberType::MEMBER],
            );
        }
    }
}
