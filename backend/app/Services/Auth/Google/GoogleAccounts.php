<?php

namespace App\Services\Auth\Google;

use App\Models\Customer;
use App\Models\OneTimeLink;
use App\Models\User;
use App\Services\Auth\AccountEmailLimit;
use App\Services\Auth\CustomerActivationService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;

/**
 * Which account of the site belongs to a Google account (ADR 0057). Google proves who the person is. That the
 * address is theirs too is proven by Google when it vouches for it, or else by the emailed link or the password.
 */
class GoogleAccounts
{
    public function __construct(private readonly CustomerActivationService $activation) {}

    /**
     * The linked account, by Google's own number for the person, so a changed email opens it as well. Or else
     * the one with the address, whose link nobody has proven yet: see isProven().
     */
    public function of(GoogleIdentity $google): ?User
    {
        return User::query()->where('google_id', $google->id)->whereNotNull('activated_at')->lockForUpdate()->first()
            ?? User::whoseEmailIs($google->email)->lockForUpdate()->first();
    }

    public function isLinked(User $account, GoogleIdentity $google): bool
    {
        return $account->google_id === $google->id && $account->activated_at !== null;
    }

    /**
     * Whether the account is this person's without its password. Google's word for the address of today is enough,
     * but not to move the link from another Google account. A link is enough until somebody took the account back.
     */
    public function isProven(User $account, GoogleIdentity $google): bool
    {
        $isLinked = $this->isLinked($account, $google);

        return $isLinked && ! $account->google_asks_password
            || ($isLinked || $account->google_id === null) && $google->vouchesForEmail && $account->hasEmail($google->email);
    }

    /**
     * From now on this Google account opens it. Only the password ends the question for it: Google's word is about
     * the address of today, which can still be the one that somebody else gave the account.
     */
    public function link(User $account, GoogleIdentity $google, bool $byPassword = false): void
    {
        // An account that nobody activated can still hold the number, from before the address changed at Google.
        User::query()->where('google_id', $google->id)->whereNull('activated_at')->whereKeyNot($account->id)->update(['google_id' => null]);
        $account->forceFill(['google_id' => $google->id, ...($byPassword ? ['google_asks_password' => false] : [])])->save();
    }

    /**
     * Gives an account that nobody has activated, a new one too, to this person. It is active at once when
     * Google vouches for the address, and otherwise from the emailed link (ADR 0055). A password and links
     * from before can be a stranger's, so they end. The name, phone and address stay.
     *
     * @param  string  $language  of the site the customer is reading, for the email
     */
    public function claim(User $account, GoogleIdentity $google, string $language): void
    {
        if ($google->vouchesForEmail || $account->google_id !== $google->id) {
            $this->link($account, $google);
            $account->forceFill(['password' => null, 'google_asks_password' => false, 'activated_at' => $google->vouchesForEmail ? now() : null])->save();
            OneTimeLink::revokeUnused($account);
            Password::deleteToken($account);
        }
        // Another press before the link is opened leaves the one in the inbox working.
        if ($account->activated_at === null && ! OneTimeLink::isWaiting($account, OneTimeLink::ACTIVATION)) {
            $allowed = AccountEmailLimit::allows('sign-up', $account->email);
            $this->activation->emailTo($account->email, $allowed ? $account : null, $language);
        }
    }

    /**
     * A new customer's account, for claim().
     *
     * @return User|null null when another request stored the address first
     */
    public function create(GoogleIdentity $google): ?User
    {
        try {
            return DB::transaction(function () use ($google): User {
                $user = (new User)->forceFill([
                    'first_name' => $google->firstName,
                    'last_name' => $google->lastName,
                    'email' => $google->email,
                    'type' => 'customers',
                    'activated_at' => null,
                ]);
                $user->save();
                Customer::query()->create(['user_id' => $user->id]);

                // With the columns that the database fills, such as session_version.
                return $user->refresh();
            });
        } catch (UniqueConstraintViolationException) {
            return null;
        }
    }
}
