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
            if ($locked->activated_at === null) {
                // Nobody has proven that Google account's link either (ADR 0057), and this password comes from the inbox or an admin.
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
            // Somebody with one of those sessions can have linked their own Google account, or can do it until the
            // account has its owner's address again. So this does not ask whether there is a link now (ADR 0057).
            'google_asks_password' => true,
        ])->save();
        DB::table('sessions')->where('user_id', $user->id)->delete();
        $user->tokens()->delete();
        // A link opened before on a shared computer must not win over what the account has now.
        Password::deleteToken($user);
        // Whoever had one of those sessions may have asked for it, and its link would give them the account.
        OneTimeLink::revokeUnused($user, OneTimeLink::EMAIL_CHANGE);
    }
}
