<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Support\Facades\RateLimiter;

/**
 * How many account emails one address gets in an hour, whoever asks (ADR 0055). Past the limit the
 * caller sends nothing. A public page still answers as usual, and only the signed-in owner of the
 * address is told (ADR 0057). The limit per device is the `account-email` route limiter.
 */
final class AccountEmailLimit
{
    public const TOO_MANY = 'Too many requests for an email. Try again later.';

    /** Counts this request. Call it for every address, known or not, so the count tells nothing. */
    public static function allows(string $action, string $address): bool
    {
        return RateLimiter::attempt(
            'account-email:'.$action.':'.hash('sha256', User::normalizeEmail($address)),
            (int) config('auth.account_emails_per_address'),
            fn (): bool => true,
            3600,
        );
    }
}
