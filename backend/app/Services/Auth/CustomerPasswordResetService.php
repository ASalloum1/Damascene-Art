<?php

namespace App\Services\Auth;

use App\Mail\PasswordResetMail;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;

/** «نسيت كلمة المرور»: a new password through a link sent to the customer's email (ADR 0055). */
class CustomerPasswordResetService
{
    public function __construct(private readonly RevokeUserCredentials $credentials) {}

    /**
     * The same for every address: one token is made and one email queued. The email of an address
     * that must get none carries a token no account has, so it is dropped when its turn comes.
     */
    public function requestLink(string $address, string $language): void
    {
        $allowed = AccountEmailLimit::allows('password', $address);
        DB::transaction(function () use ($address, $language, $allowed): void {
            $user = User::whoseEmailIs($address)->lockForUpdate()->first();
            $getsLink = $allowed && $user && $user->isActiveCustomer();
            // Not sendResetLink() of Illuminate\Auth\Passwords\PasswordBroker: it waits until its
            // $timeboxDuration of 200 ms has passed, for a known address with the database already
            // locked, and it drops a request that comes within `throttle` seconds (config/auth.php).
            $link = new PasswordResetLink($user?->id, $getsLink ? Password::createToken($user) : self::tokenOfNobody());
            Mail::to($user->email ?? $address)->locale($language)->send(new PasswordResetMail($link));
        });
    }

    /** «إنشاء كلمة مرور»: the same link, to the email of the signed-in account. False past the limit. */
    public function sendLinkTo(User $account, string $language): bool
    {
        if (! AccountEmailLimit::allows('password', $account->email)) {
            return false;
        }
        DB::transaction(function () use ($account, $language): void {
            $link = new PasswordResetLink($account->id, Password::createToken($account));
            Mail::to($account->email)->locale($language)->send(new PasswordResetMail($link));
        });

        return true;
    }

    /** Whether the link still works. Asking does not use it up. */
    public function works(string $link): bool
    {
        return PasswordResetLink::open($link)?->account() !== null;
    }

    /** False when the link does not work any more. */
    public function reset(string $link, string $password): bool
    {
        return DB::transaction(function () use ($link, $password): bool {
            $user = PasswordResetLink::open($link)?->account();
            if (! $user) {
                return false;
            }
            // Also ends this link.
            $this->credentials->changePassword($user, $password);
            // The link reached the inbox, so it proves the address as an activation link does.
            $user->forceFill(['activated_at' => $user->activated_at ?? now()])->save();

            return true;
        });
    }

    /** Takes the steps of a real token in the same order, and leaves none behind. */
    private static function tokenOfNobody(): string
    {
        $nobody = new User(['email' => Str::random(40)]);
        $token = Password::createToken($nobody);
        Password::deleteToken($nobody);

        return $token;
    }
}
