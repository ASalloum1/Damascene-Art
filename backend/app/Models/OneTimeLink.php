<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/**
 * A link emailed to prove that an address belongs to its account (ADR 0055). It works once, for
 * 24 hours, and a new one for the same purpose replaces it. Only the token's hash is stored:
 *
 *     $token = OneTimeLink::issue($user, OneTimeLink::ACTIVATION, $user->email);
 *     $link = OneTimeLink::findByToken(OneTimeLink::ACTIVATION, $token);
 *     if ($link?->use()) { ... $link->user and $link->email are proven ... }
 */
#[Fillable(['user_id', 'purpose', 'email', 'token_hash', 'expires_at', 'used_at'])]
class OneTimeLink extends Model
{
    public const ACTIVATION = 'activation';

    /** Sent to a new address, which waits in `email` until the customer confirms it. */
    public const EMAIL_CHANGE = 'email-change';

    /** Why a link was refused, as the pages read it: its time is over, or it is no link of an account any more. */
    public const EXPIRED = 'link_expired';

    public const INVALID = 'link_invalid';

    private const HOURS = 24;

    /** The new token, which only the email may hold. Any earlier link for this purpose stops working. */
    public static function issue(User $user, string $purpose, string $email): string
    {
        $token = Str::random(64);
        self::query()->updateOrCreate(['user_id' => $user->id, 'purpose' => $purpose], [
            'email' => $email,
            'token_hash' => self::hash($token),
            'expires_at' => now()->addHours(self::HOURS),
            'used_at' => null,
        ]);

        return $token;
    }

    /** The links that nobody opened yet, of every purpose or of one. A used one stays, so that its page can say so. */
    public static function revokeUnused(User $user, ?string $purpose = null): void
    {
        self::query()->where('user_id', $user->id)->whereNull('used_at')
            ->when($purpose, fn (Builder $links) => $links->where('purpose', $purpose))
            ->delete();
    }

    /** The new email that waits for confirmation, or null when none does or its link has expired. */
    public static function pendingEmail(User $user): ?string
    {
        $link = self::latest($user, self::EMAIL_CHANGE);

        return $link?->isUsable() ? $link->email : null;
    }

    /** Whether a link for this purpose is in the inbox and still works. */
    public static function isWaiting(User $user, string $purpose): bool
    {
        return self::latest($user, $purpose)?->isUsable() ?? false;
    }

    private static function latest(User $user, string $purpose): ?self
    {
        return self::query()->where('user_id', $user->id)->where('purpose', $purpose)->first();
    }

    /** Also finds a used or expired link, so that the page can say which it is. */
    public static function findByToken(string $purpose, string $token): ?self
    {
        return self::query()->where('purpose', $purpose)->where('token_hash', self::hash($token))->first();
    }

    public function isUsable(): bool
    {
        return $this->used_at === null && $this->expires_at->isFuture();
    }

    /** False when the link was used, expired or replaced, also by a request running at this moment. */
    public function use(): bool
    {
        return self::query()->whereKey($this->id)->where('token_hash', $this->token_hash)
            ->whereNull('used_at')->where('expires_at', '>', now())
            ->update(['used_at' => now()]) === 1;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    private static function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'used_at' => 'datetime'];
    }
}
