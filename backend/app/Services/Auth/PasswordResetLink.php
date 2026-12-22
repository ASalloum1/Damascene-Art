<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Password;

/**
 * What an emailed password link carries: the account and the token of Laravel's password broker,
 * encrypted into one value. The address shows nobody's email or ID, and nobody can put a guessed
 * token beside an account to see from the answer's time whether a link is waiting there (ADR 0055).
 */
final class PasswordResetLink
{
    public function __construct(public readonly ?int $accountId, private readonly string $token) {}

    /** The part of the emailed address after the #. */
    public function sealed(): string
    {
        return rtrim(strtr(Crypt::encryptString($this->accountId.'|'.$this->token), '+/', '-_'), '=');
    }

    /** Null when this server did not make it. */
    public static function open(string $sealed): ?self
    {
        try {
            $parts = explode('|', Crypt::decryptString(strtr($sealed, '-_', '+/')), 2);
        } catch (DecryptException) {
            return null;
        }

        return count($parts) === 2 ? new self((int) $parts[0], $parts[1]) : null;
    }

    /**
     * The account whose password this link can change now, locked for the caller's transaction. Null
     * after an hour, once the link was used or replaced, and when the account is disabled, became
     * staff or has another address: the broker finds the token by the account's current one.
     */
    public function account(): ?User
    {
        $user = User::query()->lockForUpdate()->find($this->accountId);

        return $user && CustomerActivationService::isActiveCustomer($user) && Password::tokenExists($user, $this->token) ? $user : null;
    }
}
