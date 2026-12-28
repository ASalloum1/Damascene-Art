<?php

namespace App\Services\shared;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\RateLimiter;

/** A person's paid pictures of the day, read from the limiter that counts them (#404). */
class SceneAllowance
{
    public const LIMITER = 'scene-staff';

    public const CUSTOMER_LIMITER = 'scene-customer-edit';

    private const DAY = 86400;

    /**
     * What a person has left.
     *
     * @return array{daily_limit: int, remaining: int, resets_at: string|null}
     */
    public function of(string $limiter, Request $request): array
    {
        [$day, $key] = $this->day($limiter, $request);
        $used = RateLimiter::attempts($key);

        return [
            'daily_limit' => $day->maxAttempts,
            'remaining' => max(0, $day->maxAttempts - $used),
            // The 24 hours begin with the first picture, not at midnight.
            'resets_at' => $used > 0 ? now()->addSeconds(RateLimiter::availableIn($key))->toISOString() : null,
        ];
    }

    /** A press that asked for no picture is none of the day's. The minute still counts it, because each one sends a photo. */
    public function giveBack(string $limiter, Request $request): void
    {
        [$day, $key] = $this->day($limiter, $request);
        RateLimiter::decrement($key, $day->decaySeconds);
    }

    /** @return array{Limit, string} the limit of the day, and the name under which the `throttle` middleware counts it */
    private function day(string $limiter, Request $request): array
    {
        /** @var Limit $day */
        $day = Collection::wrap(RateLimiter::limiter($limiter)($request))
            ->firstOrFail(fn (Limit $limit): bool => $limit->decaySeconds === self::DAY);

        return [$day, md5($limiter.$day->key)];
    }
}
