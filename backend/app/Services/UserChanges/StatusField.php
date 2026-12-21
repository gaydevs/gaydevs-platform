<?php

namespace App\Services\UserChanges;

use App\Enums\MemberType;
use App\Exceptions\UserChangeRefusedException;
use App\Models\User;
use Illuminate\Validation\Rule;

class StatusField extends UserField
{
    private const LABELS = [User::STATUS_ACTIVE => 'Ativo', User::STATUS_INACTIVE => 'Inativo'];

    public function name(): string
    {
        return 'status';
    }

    public function label(): string
    {
        return 'Status';
    }

    public function rules(): array
    {
        return ['required', 'string', Rule::in([User::STATUS_ACTIVE, User::STATUS_INACTIVE])];
    }

    public function describe(mixed $old, mixed $new): string
    {
        return 'Status: '.(self::LABELS[$old] ?? (string) $old).' → '.(self::LABELS[$new] ?? (string) $new);
    }

    public function authorize(User $actor, User $target, mixed $new): void
    {
        if ($new !== User::STATUS_INACTIVE) {
            return;
        }

        if ($actor->is($target)) {
            throw new UserChangeRefusedException('Você não pode desativar a si mesmo.', 'self_deactivation');
        }

        // The service holds a lock on the active admins while it calls this, so the count cannot change under it.
        $otherActiveAdmins = User::query()
            ->where('status', User::STATUS_ACTIVE)->where('member_type', MemberType::ADMIN)
            ->whereKeyNot($target->getKey())->count();
        if ($target->member_type === MemberType::ADMIN && $otherActiveAdmins === 0) {
            throw new UserChangeRefusedException('Não é possível desativar o último admin ativo.', 'last_admin');
        }
    }
}
