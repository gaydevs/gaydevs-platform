<?php

namespace App\Http\Controllers;

use App\Http\Requests\UpdateUserRequest;
use App\Models\User;
use App\Models\UserChangeLog;
use App\Services\UserChanges\EditableUserFields;
use App\Services\UserChanges\UserChangeService;
use Illuminate\Http\JsonResponse;

class AdminUserController extends Controller
{
    public function __construct(private readonly UserChangeService $changes, private readonly EditableUserFields $fields) {}

    public function index(): JsonResponse
    {
        // Every user, inactive ones included; e-mail is not returned.
        $users = User::query()->orderBy('name')->orderBy('id')->get()
            ->map(fn (User $user): array => $this->summary($user));

        return $this->respond(['data' => $users]);
    }

    public function show(string $id): JsonResponse
    {
        return $this->respond($this->detail(User::query()->findOrFail($id)));
    }

    public function update(UpdateUserRequest $request, string $id): JsonResponse
    {
        $target = User::query()->findOrFail($id);
        $input = $request->validated();
        $result = $this->changes->apply(
            $target, $request->user(), $input['changes'], (int) $input['expected_version'],
            $input['event_key'], $input['reason'] ?? null,
        );

        return $this->respond([...$this->detail($result['user']), 'changed' => $result['changed']]);
    }

    private function summary(User $user): array
    {
        return [
            'id' => $user->id, 'name' => $user->name, 'status' => $user->status,
            'member_type' => $user->member_type->value, 'row_version' => $user->row_version,
        ];
    }

    private function detail(User $user): array
    {
        $history = UserChangeLog::query()->with('actor:id,name')->where('user_id', $user->id)
            ->orderByDesc('occurred_at')->orderByDesc('id')->get()
            ->map(function (UserChangeLog $log): array {
                $known = $this->fields->has($log->field);
                $field = $known ? $this->fields->get($log->field) : null;

                return [
                    'id' => $log->id, 'operation_id' => $log->operation_id, 'field' => $log->field,
                    'label' => $field?->label() ?? $log->field,
                    'old_value' => $log->old_value, 'new_value' => $log->new_value,
                    'description' => $field?->describe($log->old_value, $log->new_value)
                        ?? $log->field.': '.json_encode($log->old_value).' → '.json_encode($log->new_value),
                    'reason' => $log->reason, 'actor_name' => $log->actor?->name,
                    'occurred_at' => $log->occurred_at->toIso8601String(),
                ];
            });

        return ['user' => $this->summary($user), 'history' => $history];
    }

    private function respond(array $payload): JsonResponse
    {
        return response()->json($payload)->header('Cache-Control', 'private, no-store');
    }
}
