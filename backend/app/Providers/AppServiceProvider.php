<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // POST /api/scene/customer-edit: every call is a billed image
        // generation. The answer carries the error_code the scene editor
        // reads (SceneEditorPage.jsx, describeError).
        RateLimiter::for('scene-customer-edit', function (Request $request): array {
            $key = (string) ($request->user()?->id ?? $request->ip());
            $tooMany = fn (Request $request, array $headers) => response()->json([
                'error_code' => 'rate_limited',
                'message' => 'كثرة المحاولات. حاول مرة أخرى بعد قليل.',
            ], 429, $headers);

            return [
                Limit::perMinute((int) config('services.scene.customer_edit_per_minute', 5))
                    ->by('minute:'.$key)
                    ->response($tooMany),
                Limit::perDay((int) config('services.scene.customer_edit_per_day', 30))
                    ->by('day:'.$key)
                    ->response($tooMany),
            ];
        });
    }
}
