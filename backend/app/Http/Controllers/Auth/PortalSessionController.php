<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Auth\PortalActorAccess;
use App\Services\customers\ProfilePhotoService;
use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpFoundation\Response;

class PortalSessionController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $scope = $request->attributes->get('portal.scope');
            $guard = Auth::guard($scope);
            if ($current = $guard->user()) {
                if (is_string($request->input('email')) && User::normalizeEmail($request->input('email')) === User::normalizeEmail($current->email)) {
                    return $this->identity($request, $current, $scope);
                }

                return response()->json(['message' => 'A different account is already signed in.', 'code' => 'already_authenticated'], 409);
            }

            $validation = Validator::make($request->all(), [
                'email' => ['required', 'string', 'email', 'max:255'],
                'password' => ['required', 'string'],
                'remember' => ['sometimes', 'boolean'],
            ]);
            if ($validation->fails()) {
                return response()->json(['message' => 'Validation failed.', 'errors' => $validation->errors()], 422);
            }
            $data = $validation->validated();
            $user = User::whoseEmailIs($data['email'])->lockForUpdate()->first();
            if (! $user) {
                // As long as the check below, so the time does not tell who has an account. A fixed text:
                // PHP refuses to hash a typed password with a NUL byte (ext/standard/password.c).
                Hash::make('unknown address');
            }
            if (! $user || ! Hash::check($data['password'], $user->password)) {
                return response()->json(['message' => 'Invalid credentials.'], 401);
            }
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
            $remember = $data['remember'] ?? false;
            $request->session()->getHandler()->expectGuestConsumption();
            $guard->login($user, false);
            $request->session()->getHandler()->allowNewGrant($request->session()->getId(), $user->id, $user->session_version, $remember);
            $request->attributes->set('portal.issued', true);
            $request->attributes->set('portal.cookie_minutes', $remember ? ($scope === 'customer' ? 43200 : 10080) : 0);
            $user->forceFill(['last_active_at' => now()])->save();

            return $this->identity($request, $user, $scope);
        }, 'Unable to log in right now.', 'PortalSessionController.login', translateHttpExceptions: true);
    }

    public function me(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $scope = $request->attributes->get('portal.scope');
            $user = Auth::guard($scope)->user();

            return $user ? $this->identity($request, $user, $scope) : response()->json(['message' => 'Unauthenticated.'], 401);
        }, 'Unable to retrieve session right now.', 'PortalSessionController.me', translateHttpExceptions: true);
    }

    public function logout(Request $request): Response
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            Auth::guard($request->attributes->get('portal.scope'))->logoutCurrentDevice();
            $request->session()->getHandler()->destroy($request->session()->getId());
            $request->attributes->set('portal.ended', true);

            return response()->json(null, 204);
        }, 'Unable to log out right now.', 'PortalSessionController.logout', translateHttpExceptions: true);
    }

    private function identity(Request $request, User $user, string $scope): JsonResponse
    {
        $identity = $user->only(['id', 'type', 'first_name', 'last_name', 'email', 'phone', 'address']);
        $identity['broadcast_channel_key'] = app(BroadcastChannelGrantService::class)->keyForRequest($request, $user, $scope);
        if ($scope === 'customer') {
            $identity['profile_photo_url'] = ProfilePhotoService::url($user);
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
