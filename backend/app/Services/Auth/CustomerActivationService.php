<?php

namespace App\Services\Auth;

use App\Mail\AccountExistsMail;
use App\Mail\ActivationMail;
use App\Models\OneTimeLink;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/** Proves that a new customer's email is theirs, through a link sent to it (ADR 0055). */
class CustomerActivationService
{
    public const ACTIVATED = 'activated';

    public const ALREADY_ACTIVE = 'already_active';

    public const EXPIRED = 'link_expired';

    public const INVALID = 'link_invalid';

    public static function isWaiting(User $user): bool
    {
        return $user->activated_at === null && self::isActiveCustomer($user);
    }

    /**
     * Queues the one email this address gets: a new link, or "you have an account". An unknown
     * address, staff and disabled accounts get none, but queueing nothing would answer faster and
     * give them away. Their email carries a token that no link has, so it is dropped when its turn comes.
     */
    public function emailTo(string $address, ?User $user, string $language): void
    {
        $email = match (true) {
            $user === null || ! self::isActiveCustomer($user) => new ActivationMail($user?->id, Str::random(64)),
            $user->activated_at !== null => new AccountExistsMail($user->id),
            default => new ActivationMail($user->id, OneTimeLink::issue($user, OneTimeLink::ACTIVATION, $user->email)),
        };
        Mail::to($user->email ?? $address)->locale($language)->send($email);
    }

    /** "Send me a new link": the same for every address, and nothing past the limit for one address. */
    public function requestLink(string $address, string $language): void
    {
        $allowed = AccountEmailLimit::allows('activation', $address);
        DB::transaction(function () use ($address, $language, $allowed): void {
            $user = User::whoseEmailIs($address)->lockForUpdate()->first();
            $this->emailTo($address, $allowed ? $user : null, $language);
        });
    }

    /** @return self::ACTIVATED|self::ALREADY_ACTIVE|self::EXPIRED|self::INVALID */
    public function activate(string $token): string
    {
        return DB::transaction(function () use ($token): string {
            $link = OneTimeLink::findByToken(OneTimeLink::ACTIVATION, $token);
            $user = $link?->user()->lockForUpdate()->first();

            return match (true) {
                $user === null, ! self::isActiveCustomer($user) => self::INVALID,
                $user->activated_at !== null => self::ALREADY_ACTIVE,
                // An admin gave the account another address after the link was sent.
                User::normalizeEmail($user->email) !== User::normalizeEmail($link->email) => self::INVALID,
                ! $link->use() => self::EXPIRED,
                default => $user->forceFill(['activated_at' => now()])->save() ? self::ACTIVATED : self::INVALID,
            };
        });
    }

    private static function isActiveCustomer(User $user): bool
    {
        return $user->type === 'customers' && PortalActorAccess::isActive($user);
    }
}
