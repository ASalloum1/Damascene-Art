<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Support\Facades\Hash;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ActorLoginService
{
    /**
     * @return array{token: string, user: User}
     */
    public function login(array $credentials): array
    {
        $user = User::query()
            ->where('email', $credentials['email'])
            ->first();

        if (! $user || ! Hash::check($credentials['password'], $user->password)) {
            throw new HttpException(401, 'Invalid credentials.');
        }

        if (ApiPresenter::normalizeUserStatus($user->status) === 'disabled') {
            throw new HttpException(403, 'This account has been disabled.');
        }

        $relation = match ($user->type) {
            'admin' => 'admin',
            'customers' => 'customer',
            'store-manager' => 'storeManager',
            default => throw new HttpException(403, 'This account is not allowed to log in.'),
        };

        $user->load($relation);

        if (! $user->{$relation}) {
            throw new HttpException(403, 'This actor account is not configured correctly.');
        }

        $user->forceFill([
            'last_active_at' => now(),
        ])->save();

        $user->tokens()->delete();

        return [
            'token' => $user->createToken($user->type.'-api-token', [$user->type])->plainTextToken,
            'user' => $user,
        ];
    }
}
