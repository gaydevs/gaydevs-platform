<?php

namespace App\Http\Controllers;

use App\Http\Requests\UpdateUserRequest;
use App\Http\Resources\MemberListItemResource;
use App\Http\Resources\MemberProfileResource;
use App\Http\Resources\MemberSummaryResource;
use App\Http\Resources\UserChangeLogResource;
use App\Models\AuthenticatedSession;
use App\Models\User;
use App\Models\UserChangeLog;
use App\Services\UserChanges\UserChangeService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

class AdminUserController extends Controller
{
    public function __construct(private readonly UserChangeService $changes) {}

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
            $input['event_key'], $input['reason'] ?? null, $this->credentialCheck($request),
        );

        return $this->respond([...$this->detail($result['user']), 'changed' => $result['changed'], 'replayed' => $result['replayed']]);
    }

    /** Re-checks, inside the write transaction, that the session or token that authorized this request is still valid. */
    private function credentialCheck(Request $request): Closure
    {
        $sessionId = $request->hasSession() ? $request->session()->get(AuthenticatedSession::SESSION_KEY) : null;
        $token = $request->user()?->currentAccessToken();
        $tokenId = $token instanceof PersonalAccessToken && $token->exists ? $token->getKey() : null;

        return function (User $author) use ($sessionId, $tokenId): bool {
            if ($tokenId !== null) {
                return PersonalAccessToken::query()->whereKey($tokenId)->where('tokenable_id', $author->getKey())
                    ->where(fn ($query) => $query->whereNull('expires_at')->orWhere('expires_at', '>', now()))->exists();
            }
            if ($sessionId === null) {
                return true; // no durable record (tests, legacy sessions): nothing more to judge here
            }

            return AuthenticatedSession::query()->whereKey((int) $sessionId)->where('user_id', $author->getKey())
                ->whereNull('ended_at')->exists();
        };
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
