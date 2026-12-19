<?php

namespace Database\Seeders;

use App\Enums\MemberType;
use App\Models\User;
use Database\Seeders\Concerns\RefusesOutsideLocal;
use Illuminate\Database\Seeder;

class DevelopmentUserSeeder extends Seeder
{
    use RefusesOutsideLocal;

    /** @var array<int, array{0: string, 1: string, 2: string, 3: MemberType}> name, e-mail, status and type of each person */
    public const USERS = [
        ['Alex Monteiro', 'alex.dev@frontend.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Bruno Santos', 'bruno.backend@backend.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Caio Oliveira', 'caio.inativo@qa.test', User::STATUS_INACTIVE, MemberType::MEMBER],
        ['Daniel Ferreira', 'daniel.cloud@cloud.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Eduardo Lima', 'edu.mobile@mobile.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Felipe Costa', 'felipe.dados@dados.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Gabriel Rocha', 'gabriel.sec@seguranca.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Henrique Alves', 'henrique.produto@produto.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Igor Martins', 'igor.design@design.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['João Ribeiro', 'joao.devops@devops.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Kaique Barros', 'kaique.mobile@games.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Leonardo Nunes', 'leonardo.front@web.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Murilo Cardoso', 'murilo.dados@ia.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Nicolas Prado', 'nicolas.infra@redes.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        ['Otávio Freitas', 'otavio.inativo@legado.test', User::STATUS_INACTIVE, MemberType::MEMBER],
        ['Pedro Lopes', 'pedro.sec@appsec.test', User::STATUS_ACTIVE, MemberType::MEMBER],
        // Começa com "admin" no nome e no e-mail: a busca do login casa pelo começo, então digitar "admin" o encontra.
        ['Admin Gdev', 'admin.gdev@admin.test', User::STATUS_ACTIVE, MemberType::ADMIN],
        ['Marcelo Duarte', 'marcelo.admin@diretoria.test', User::STATUS_ACTIVE, MemberType::ADMIN],
        ['Ricardo Almeida', 'ricardo.admin@gestao.test', User::STATUS_ACTIVE, MemberType::ADMIN],
        ['Sérgio Tavares', 'sergio.admin@comunidade.test', User::STATUS_INACTIVE, MemberType::ADMIN],
    ];

    public function run(): void
    {
        $this->refuseOutsideLocal();
        if (! config('development.seed_enabled')) {
            return;
        }

        foreach (self::USERS as [$name, $email, $status, $type]) {
            User::query()->updateOrCreate(
                ['email' => $email],
                [
                    'name' => $name,
                    'status' => $status,
                    // Só os administradores fixam o papel; os demais mantêm o que já tiverem
                    // (um usuário promovido para testar autorização não perde o papel ao reiniciar).
                    ...($type === MemberType::ADMIN ? ['member_type' => $type] : []),
                ],
            );
        }
    }
}
