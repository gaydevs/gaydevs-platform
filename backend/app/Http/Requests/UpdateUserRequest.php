<?php

namespace App\Http\Requests;

use App\Services\UserChanges\EditableUserFields;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;

class UpdateUserRequest extends FormRequest
{
    /** Set by the server (path, session, row); never accepted from the body. */
    private const FORBIDDEN = ['actor_user_id', 'user_id', 'id', 'row_version'];

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $fields = app(EditableUserFields::class);
        $rules = [
            'changes' => ['required', 'array:'.implode(',', $fields->names()), 'min:1'],
            'expected_version' => ['required', 'integer', 'min:1'],
            'event_key' => ['required', 'string', 'max:128', 'regex:/^[A-Za-z0-9._:-]+$/'],
            'reason' => ['nullable', 'string', 'max:255'],
        ];
        foreach ($fields->names() as $name) {
            $rules['changes.'.$name] = ['sometimes', ...$fields->get($name)->rules()];
        }

        return $rules;
    }

    /** @return array<int, callable> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            foreach (self::FORBIDDEN as $key) {
                if ($this->has($key)) {
                    $validator->errors()->add($key, 'Este campo é definido pelo servidor.');
                }
            }
        }];
    }
}
