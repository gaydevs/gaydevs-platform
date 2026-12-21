<?php

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Admin view of a user in the members area. E-mail and other sensitive data are
 * deliberately left out; widening this needs its own decision.
 *
 * @mixin User
 */
class MemberSummaryResource extends JsonResource
{
    public static $wrap = null;

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id, 'name' => $this->name, 'status' => $this->status,
            'member_type' => $this->member_type->value, 'row_version' => $this->row_version,
        ];
    }
}
