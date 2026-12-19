<?php

namespace App\Services\UserChanges;

use App\Models\User;

/**
 * Definition of a user field that admins may edit. Registering one in {@see EditableUserFields} is all it takes
 * to edit the field and have every change logged in the same format.
 */
abstract class UserField
{
    /** Name used in requests and in the log (`user_change_logs.field`). */
    abstract public function name(): string;

    /** Human label shown in the history. */
    abstract public function label(): string;

    /** Validation rules for the new value. @return array<int, mixed> */
    abstract public function rules(): array;

    /** How a change reads in the history. */
    abstract public function describe(mixed $old, mixed $new): string;

    /** Who may make this change; throws UserChangeRefusedException (or HTTP 403) when not allowed. */
    public function authorize(User $actor, User $target, mixed $new): void {}

    /** The value as stored today (and as logged). */
    public function read(User $target): mixed
    {
        return $target->getAttribute($this->name());
    }

    public function write(User $target, mixed $value): void
    {
        $target->setAttribute($this->name(), $value);
    }
}
