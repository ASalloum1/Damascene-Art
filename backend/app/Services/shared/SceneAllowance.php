<?php

namespace App\Services\shared;

use App\Http\Controllers\SceneController;
use App\Models\CustomerSceneEdit;
use Closure;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

/** Customers spend a picture only when it is saved. Staff still count attempts (#404). */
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
        if ($limiter === self::CUSTOMER_LIMITER) {
            return $this->customerDay(Cache::store(config('cache.limiter'))->get($this->customerKey($request), []));
        }

        [$day, $key] = $this->day($limiter, $request);
        $used = RateLimiter::attempts($key);

        return [
            'daily_limit' => $day->maxAttempts,
            'remaining' => max(0, $day->maxAttempts - $used),
            // The 24 hours begin with the first picture, not at midnight.
            'resets_at' => $used > 0 ? now()->addSeconds(RateLimiter::availableIn($key))->toISOString() : null,
        ];
    }

    private function customerKey(Request $request): string
    {
        return self::CUSTOMER_LIMITER.':pictures:'.$request->user()->id;
    }

    /**
     * The lock covers just the check and the reservation, never drawing or saving. Each request can release
     * only its own place, even when another picture has started a new day in the meantime.
     *
     * @param  Closure(): ?CustomerSceneEdit  $draw
     */
    public function forCustomer(Request $request, Closure $draw): ?CustomerSceneEdit
    {
        $key = $this->customerKey($request);
        $id = (string) Str::uuid();
        $this->changePictures($key, $id, reserve: true);
        $picture = null;
        try {
            return $picture = $draw();
        } finally {
            if ($picture === null) {
                $this->changePictures($key, $id, reserve: false);
            }
        }
    }

    private function changePictures(string $key, string $id, bool $reserve): void
    {
        $cache = Cache::store(config('cache.limiter'));
        $cache->lock($key.':lock', 5)->block(2, function () use ($cache, $key, $id, $reserve) {
            $pictures = $cache->get($key, []);
            if ($reserve) {
                $day = $this->customerDay($pictures);
                if ($day['remaining'] === 0) {
                    throw new HttpResponseException(response()->json([
                        'error_code' => 'rate_limited', 'message' => SceneController::RATE_LIMITED_MESSAGE, 'allowance' => $day,
                    ], 429, ['Retry-After' => max(1, (reset($pictures) ?: now()->timestamp) + self::DAY - now()->timestamp)]));
                }
                $pictures[$id] = now()->timestamp;
            } elseif (isset($pictures[$id])) {
                unset($pictures[$id]);
            } else {
                return;
            }
            if (! $pictures) {
                $cache->forget($key);
            } elseif (! $cache->put($key, $pictures, now()->setTimestamp(reset($pictures) + self::DAY))) {
                abort(503);
            }
        });
    }

    /** @param  array<string, int>  $pictures  start time of each saved or pending picture, in order */
    private function customerDay(array $pictures): array
    {
        $limit = (int) config('services.scene.customer_edit_per_day');

        return [
            'daily_limit' => $limit,
            'remaining' => max(0, $limit - count($pictures)),
            'resets_at' => $pictures ? now()->setTimestamp(reset($pictures) + self::DAY)->toISOString() : null,
        ];
    }

    public function giveBackStaffDuplicate(Request $request): void
    {
        [$day, $key] = $this->day(self::LIMITER, $request);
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
