<?php

namespace App\Http\Controllers\Concerns;

use App\Models\User;
use App\Services\Auth\PortalActorAccess;
use App\Services\customers\ProfilePhotoService;
use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use SensitiveParameter;

/**
 * Who may sign in, and the one place that signs them in. The email with its password and Google
 * (ADR 0057) only prove who the visitor is.
 */
trait OpensPortalSessions
{
    /** Signs the account in on this browser, or answers why it may not come in. */
    private function openSession(Request $request, User $user, bool $remember): JsonResponse
    {
        $scope = $request->attributes->get('portal.scope');
        if ($refusal = $this->signInRefusal($user, $scope)) {
            return $refusal;
        }
        $request->session()->getHandler()->expectGuestConsumption();
        Auth::guard($scope)->login($user, false);
        $request->session()->getHandler()->allowNewGrant($request->session()->getId(), $user->id, $user->session_version, $remember);
        $request->attributes->set('portal.issued', true);
        $request->attributes->set('portal.cookie_minutes', $remember ? ($scope === 'customer' ? 43200 : 10080) : 0);
        $user->forceFill(['last_active_at' => now()])->save();

        return $this->identity($request, $user, $scope);
    }

    /** Takes as long for no account, and for one that only Google opens, so the time tells nothing (ADR 0057). */
    private function isPasswordOf(?User $user, #[SensitiveParameter] string $password): bool
    {
        if (! $user?->password) {
            // A fixed text: PHP refuses to hash a typed password with a NUL byte (ext/standard/password.c).
            Hash::make('unknown address');
        }

        return $user !== null && Hash::check($password, $user->password);
    }

    /**
     * Why this account may not come in here, or null. Only for whoever has proven that it is theirs.
     *
     * @scramble-return JsonResponse<array{message: string, code?: string, login_url?: string}, 403> Without the null, which no answer gives
     */
    private function signInRefusal(User $user, string $scope): ?JsonResponse
    {
        if (! PortalActorAccess::isActive($user)) {
            return response()->json(['message' => 'This account has been disabled.', 'code' => 'account_disabled'], 403);
        }
        $isCustomer = $user->type === 'customers';
        if (($scope === 'customer') !== $isCustomer) {
            return response()->json(['message' => 'Use the correct login portal.', 'code' => 'wrong_portal', 'login_url' => $isCustomer ? '/login' : '/staff/login'], 403);
        }
        if ($isCustomer && $user->activated_at === null) {
            return response()->json(['message' => 'This account is not activated yet.', 'code' => 'not_activated'], 403);
        }
        $relation = match ($user->type) {
            'customers' => 'customer', 'admin' => 'admin', 'store-manager', 'online-manager' => 'storeManager', default => null,
        };
        if (! $relation || ! $user->{$relation}()->exists() || ($user->type === 'online-manager' && ! $user->storeManager()->whereHas('store', fn ($query) => $query->where('system_key', 'online-store'))->exists())) {
            return response()->json(['message' => 'This actor account is not configured correctly.'], 403);
        }

        return null;
    }

    private function alreadySignedIn(): JsonResponse
    {
        return response()->json(['message' => 'A different account is already signed in.', 'code' => 'already_authenticated'], 409);
    }

    /**
     * @scramble-return JsonResponse<array{data: array{user: array{
     *     id: int, type: string, first_name: string, last_name: string, email: string, phone: string|null,
     *     address: string|null, broadcast_channel_key: string|null, profile_photo_url?: string|null,
     *     google_picture_waiting?: bool, has_password?: bool, actor_profile_id?: int|null, store_id?: int|null
     * }}}, 200, array{}>
     */
    private function identity(Request $request, User $user, string $scope): JsonResponse
    {
        $identity = $user->only(['id', 'type', 'first_name', 'last_name', 'email', 'phone', 'address']);
        $identity['broadcast_channel_key'] = app(BroadcastChannelGrantService::class)->keyForRequest($request, $user, $scope);
        if ($scope === 'customer') {
            $identity['profile_photo_url'] = ProfilePhotoService::url($user);
            $identity['google_picture_waiting'] = $user->google_picture !== null;
            $identity['has_password'] = $user->password !== null;
        }
        if ($scope === 'staff') {
            $manager = in_array($user->type, ['store-manager', 'online-manager'], true)
                ? $user->storeManager()->with('store')->first()
                : null;
            $identity['actor_profile_id'] = match ($user->type) {
                'admin' => $user->admin()->value('id'),
                'store-manager', 'online-manager' => $manager?->id,
                default => null,
            };
            $identity['store_id'] = $manager?->store?->id;
        }

        return response()->json(['data' => ['user' => $identity]]);
    }
}
