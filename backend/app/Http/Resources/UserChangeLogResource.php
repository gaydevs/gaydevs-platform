<?php

namespace App\Http\Resources;

use App\Models\UserChangeLog;
use App\Services\UserChanges\EditableUserFields;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * One entry of a member's change history, described by the field registry. Fields no
 * longer registered still show up, with their raw values.
 *
 * @mixin UserChangeLog
 */
class UserChangeLogResource extends JsonResource
{
    public static $wrap = null;

    public function toArray(Request $request): array
    {
        $fields = app(EditableUserFields::class);
        $field = $fields->has($this->field) ? $fields->get($this->field) : null;

        return [
            'id' => $this->id, 'operation_id' => $this->operation_id, 'field' => $this->field,
            'label' => $field?->label() ?? $this->field,
            'old_value' => $this->old_value, 'new_value' => $this->new_value,
            'description' => $field?->describe($this->old_value, $this->new_value)
                ?? $this->field.': '.json_encode($this->old_value).' → '.json_encode($this->new_value),
            'reason' => $this->reason, 'actor_name' => $this->actor?->name,
            'occurred_at' => $this->occurred_at->toIso8601String(),
        ];
    }
}
