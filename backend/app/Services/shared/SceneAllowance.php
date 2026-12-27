<?php

namespace App\Services\shared;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\RateLimiter;

/** What is left of a staff member's paid pictures, read from the limiter that counts them (#404). It counts nothing itself. */
class SceneAllowance
{
    public const LIMITER = 'scene-staff';

    private const DAY = 86400;

    /** @return array{daily_limit: int, remaining: int, resets_at: string|null} */
    public function of(Request $request): array
    {
        /** @var Limit $day */
        $day = Collection::wrap(RateLimiter::limiter(self::LIMITER)($request))
            ->firstOrFail(fn (Limit $limit): bool => $limit->decaySeconds === self::DAY);
        // The name under which the `throttle` middleware counts a named limiter.
        $key = md5(self::LIMITER.$day->key);
        $used = RateLimiter::attempts($key);

        return [
            'daily_limit' => $day->maxAttempts,
            'remaining' => max(0, $day->maxAttempts - $used),
            // The 24 hours begin with the first picture, not at midnight.
            'resets_at' => $used > 0 ? now()->addSeconds(RateLimiter::availableIn($key))->toISOString() : null,
        ];
    }
}
