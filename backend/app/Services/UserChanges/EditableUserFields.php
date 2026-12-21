<?php

namespace App\Services\UserChanges;

use InvalidArgumentException;

/** The fields of a user that can be edited through {@see UserChangeService}. Today only `status`. */
class EditableUserFields
{
    /** @var array<string, UserField> */
    private array $fields = [];

    public function __construct()
    {
        $this->register(new StatusField);
    }

    public function register(UserField $field): void
    {
        $this->fields[$field->name()] = $field;
    }

    public function get(string $name): UserField
    {
        return $this->fields[$name] ?? throw new InvalidArgumentException("Unknown editable user field [{$name}].");
    }

    public function has(string $name): bool
    {
        return isset($this->fields[$name]);
    }

    /** @return list<string> */
    public function names(): array
    {
        return array_keys($this->fields);
    }
}
