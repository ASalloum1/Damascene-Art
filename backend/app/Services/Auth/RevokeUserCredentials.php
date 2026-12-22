<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Symfony\Component\HttpKernel\Exception\HttpException;

class RevokeUserCredentials
{
    public function changePassword(User $user, string $password, ?string $currentPassword = null): void
    {
        DB::transaction(function () use ($user, $password, $currentPassword): void {
            $locked = User::query()->lockForUpdate()->findOrFail($user->id);
            if ($currentPassword !== null && ! Hash::check($currentPassword, $locked->password)) {
                throw new HttpException(422, 'The current password is incorrect.');
            }

            $locked->forceFill(['password' => $password])->save();
            $this->revoke($locked);
        });
    }

    public function revoke(User $user): void
    {
        $user->forceFill([
            'session_version' => $user->session_version + 1,
            'remember_token' => null,
        ])->save();
        DB::table('sessions')->where('user_id', $user->id)->delete();
        $user->tokens()->delete();
        // Whoever had one of those sessions may have asked for it, and its link would give them the account.
        app(CustomerEmailChangeService::class)->cancel($user);
    }
}
