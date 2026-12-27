<?php

namespace App\Models;

use App\Services\Auth\Google\GoogleIdentity;
use Illuminate\Database\ConcurrencyErrorDetector;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;
use Throwable;

/**
 * One press of «الدخول عبر Google», until the account opens (ADR 0057). Each step works once, for a
 * few minutes, and only in the browser that pressed the button. The state that Google sends back and
 * the browser's cookie are stored as hashes.
 *
 *     $attempt = GoogleSignInAttempt::begin($browser, $remember, $state);
 *     $attempt = GoogleSignInAttempt::answered($browser, $state);   // Google's answer came back
 *     $attempt->prove($identity);
 *     $attempt = GoogleSignInAttempt::take($browser, $state);       // the account may open now
 *     $attempt->putBack();                                          // or not before its password
 */
#[Fillable(['state_hash', 'browser_hash', 'nonce', 'code_verifier', 'remember', 'answered_at', 'identity', 'expires_at'])]
#[Hidden(['nonce', 'code_verifier', 'identity'])]
class GoogleSignInAttempt extends Model
{
    /** For picking the account at Google. */
    public const MINUTES_AT_GOOGLE = 10;

    /** For opening the account, once Google has proven who it is. */
    public const MINUTES_TO_OPEN = 5;

    /** The same when the account wants its password too. Counted from Google's answer, so trying again adds nothing. */
    public const MINUTES_FOR_PASSWORD = 10;

    public static function begin(string $browser, bool $remember, string $state): self
    {
        self::query()->where('expires_at', '<=', now())->delete();

        return self::query()->create([
            'state_hash' => self::hash($state),
            'browser_hash' => self::hash($browser),
            'nonce' => Str::random(40),
            'code_verifier' => Str::random(64),
            'remember' => $remember,
            'expires_at' => now()->addMinutes(self::MINUTES_AT_GOOGLE),
        ]);
    }

    /** Null when this browser did not start it, or its time is over, or an answer came before. */
    public static function answered(string $browser, string $state): ?self
    {
        $marked = self::patiently(fn (): int => self::startedBy($browser, $state)->whereNull('answered_at')->update(['answered_at' => now()]));

        return $marked === 1 ? self::startedBy($browser, $state)->first() : null;
    }

    public function prove(GoogleIdentity $identity): void
    {
        self::patiently(fn (): bool => $this->update([
            'identity' => get_object_vars($identity), 'expires_at' => now()->addMinutes(self::MINUTES_TO_OPEN),
        ]));
    }

    /** The attempt with its proven identity, which opens an account once. Null as in answered(). */
    public static function take(string $browser, string $state): ?self
    {
        $attempt = self::startedBy($browser, $state)->whereNotNull('identity')->first();

        return $attempt && self::query()->whereKey($attempt->id)->delete() === 1 ? $attempt : null;
    }

    /** After take(), when the account wants its password: the same state works again, still only in this browser. */
    public function putBack(): void
    {
        $this->replicate()->fill(['expires_at' => $this->answered_at->addMinutes(self::MINUTES_FOR_PASSWORD)])->save();
    }

    public function provenIdentity(): GoogleIdentity
    {
        return new GoogleIdentity(...$this->identity);
    }

    private static function startedBy(string $browser, string $state): Builder
    {
        return self::query()->where('state_hash', self::hash($state))
            ->where('browser_hash', self::hash($browser))->where('expires_at', '>', now());
    }

    /** SQLite only: Google answers once, so a write around that answer tries again while SQLite is busy with another (ADR 0054). */
    private static function patiently(callable $write): mixed
    {
        return retry(3, $write, 100, fn (Throwable $exception): bool => (new ConcurrencyErrorDetector)->causedByConcurrencyError($exception));
    }

    private static function hash(string $value): string
    {
        return hash('sha256', $value);
    }

    protected function casts(): array
    {
        return [
            'code_verifier' => 'encrypted',
            'remember' => 'boolean',
            'answered_at' => 'datetime',
            'identity' => 'encrypted:array',
            'expires_at' => 'datetime',
        ];
    }
}
