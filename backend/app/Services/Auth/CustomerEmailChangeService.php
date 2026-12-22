<?php

namespace App\Services\Auth;

use App\Mail\EmailChangeMail;
use App\Models\OneTimeLink;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/**
 * A customer's new email replaces the current one only when the link sent to it is opened (ADR
 * 0055). Until then it waits in that link, and the current email keeps signing in and getting
 * every email.
 */
class CustomerEmailChangeService
{
    public const CONFIRMED = 'confirmed';

    public const ALREADY_CONFIRMED = 'already_confirmed';

    public const EXPIRED = 'link_expired';

    public const INVALID = 'link_invalid';

    public const OTHER_ACCOUNT = 'other_account';

    public const TAKEN = 'email_taken';

    /** The new email that waits for confirmation, or null when none does or its link has expired. */
    public static function pendingEmail(User $user): ?string
    {
        $link = OneTimeLink::query()->where('user_id', $user->id)->where('purpose', OneTimeLink::EMAIL_CHANGE)->first();

        return $link?->isUsable() ? $link->email : null;
    }

    /**
     * Does not look up who has the address: neither the answer nor its time can tell. The email to
     * an address that another account has for good is dropped when its turn comes (EmailChangeMail).
     */
    public function request(User $user, string $address, string $language): void
    {
        $address = User::normalizeEmail($address);
        $allowed = AccountEmailLimit::allows('email-change', $address);

        DB::transaction(function () use ($user, $address, $language, $allowed): void {
            // Past the limit no email goes out, so the link this address already has goes on working.
            $token = $allowed || self::pendingEmail($user) !== $address
                ? OneTimeLink::issue($user, OneTimeLink::EMAIL_CHANGE, $address)
                : null;
            // A token that no link has: its email costs the same time and is dropped too.
            Mail::to($address)->locale($language)
                ->send(new EmailChangeMail($user->id, $allowed ? $token : Str::random(64)));
        });
    }

    public function cancel(User $user): void
    {
        OneTimeLink::revokeUnused($user, OneTimeLink::EMAIL_CHANGE);
    }

    /**
     * Call this when an account was given an address, also by an admin. If it is another one, a
     * change that still waits ends, and so does every link sent to the earlier address.
     */
    public static function addressSaved(User $user, string $earlier): void
    {
        if ($user->hasEmail($earlier)) {
            return;
        }
        OneTimeLink::revokeUnused($user);
        DB::table(config('auth.passwords.users.table'))->where('email', $earlier)->delete();
    }

    /**
     * @param  User|null  $visitor  the customer signed in where the link was opened
     * @return self::CONFIRMED|self::ALREADY_CONFIRMED|self::EXPIRED|self::INVALID|self::OTHER_ACCOUNT|self::TAKEN
     */
    public function confirm(string $token, ?User $visitor): string
    {
        return DB::transaction(function () use ($token, $visitor): string {
            $link = OneTimeLink::findByToken(OneTimeLink::EMAIL_CHANGE, $token);
            $user = $link?->user()->lockForUpdate()->first();
            $holders = $link ? User::whoseEmailIs($link->email)->lockForUpdate()->get() : new Collection;

            return match (true) {
                $user === null, ! CustomerActivationService::isActiveCustomer($user) => self::INVALID,
                $visitor !== null && ! $visitor->is($user) => self::OTHER_ACCOUNT,
                $user->hasEmail($link->email) => self::ALREADY_CONFIRMED,
                // The account got yet another address after this one was confirmed.
                $link->used_at !== null => self::INVALID,
                ! $holders->every(CustomerActivationService::givesWay(...)) => self::TAKEN,
                default => $this->replaceEmail($user, $link, $holders),
            };
        });
    }

    /** @param  Collection<int, User>  $holders  accounts that nobody activated, which the proven address replaces */
    private function replaceEmail(User $user, OneTimeLink $link, Collection $holders): string
    {
        try {
            return DB::transaction(function () use ($user, $link, $holders): string {
                if (! $link->use()) {
                    return self::EXPIRED;
                }
                // Each one's customer row and links go with it.
                $holders->each->delete();
                $earlier = $user->email;
                $user->forceFill(['email' => $link->email])->save();
                self::addressSaved($user, $earlier);

                return self::CONFIRMED;
            });
        } catch (UniqueConstraintViolationException) {
            // Another account got the address after the look-up above. The link stays unused.
            return self::TAKEN;
        }
    }
}
