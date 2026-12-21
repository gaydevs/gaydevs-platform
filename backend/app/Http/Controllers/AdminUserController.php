<?php

namespace App\Http\Controllers;

use App\Http\Requests\UpdateUserRequest;
use App\Http\Resources\MemberListItemResource;
use App\Http\Resources\MemberProfileResource;
use App\Http\Resources\MemberSummaryResource;
use App\Http\Resources\UserChangeLogResource;
use App\Models\User;
use App\Models\UserChangeLog;
use App\Services\AuthenticatedSessionManager;
use App\Services\UserChanges\UserChangeService;
use Illuminate\Http\JsonResponse;

class AdminUserController extends Controller
{
    public function __construct(private readonly UserChangeService $changes, private readonly AuthenticatedSessionManager $sessions) {}

    public function index(): JsonResponse
    {
        // Every user, inactive ones included; e-mail is not returned.
        $users = User::query()->withMax('authenticatedSessions', 'last_seen_at')->orderBy('name')->orderBy('id')->get();

        return $this->respond(['data' => MemberListItemResource::collection($users)->resolve()]);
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
            $input['event_key'], $input['reason'] ?? null, $this->sessions->credentialCheck($request),
        );

        return $this->respond([...$this->detail($result['user']), 'changed' => $result['changed'], 'replayed' => $result['replayed']]);
    }

    private function detail(User $user): array
    {
        $history = UserChangeLog::query()->with('actor:id,name')->where('user_id', $user->id)
            ->orderByDesc('occurred_at')->orderByDesc('id')->get();

        return [
            'user' => MemberSummaryResource::make($user)->resolve(),
            'profile' => (new MemberProfileResource($user, $history))->resolve(),
            'history' => UserChangeLogResource::collection($history)->resolve(),
        ];
    }

    private function respond(array $payload): JsonResponse
    {
        return response()->json($payload)->header('Cache-Control', 'private, no-store');
    }
}
