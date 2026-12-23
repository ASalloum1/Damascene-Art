<?php

namespace App\Services\Auth;

use App\Models\OneTimeLink;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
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

            $locked->forceFill(['password' => $password]);
            // Set without the earlier password, it comes from the inbox or from an admin, for somebody who takes
            // the account back. A Google account that only named the address must not stay in it.
            if ($currentPassword === null && $locked->hasUnprovenGoogleLink()) {
                $locked->google_id = null;
            }
            $locked->save();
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
        // A link opened before on a shared computer must not win over what the account has now.
        Password::deleteToken($user);
        // Whoever had one of those sessions may have asked for it, and its link would give them the account.
        OneTimeLink::revokeUnused($user, OneTimeLink::EMAIL_CHANGE);
    }
}
