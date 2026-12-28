<?php

namespace App\Providers;

use App\Auth\PortalSessionManager;
use App\Exceptions\RestorationRefused;
use App\Http\Controllers\ChatbotController;
use App\Http\Controllers\SceneController;
use App\Http\Resources\Scenes\SceneAllowanceResource;
use App\Queue\PatientDatabaseConnector;
use App\Queue\PoliteSqliteConnection;
use App\Services\Auth\AccountEmailLimit;
use App\Services\reviews\JevReviewEmotionAnalyser;
use App\Services\reviews\ReviewEmotionAnalyser;
use App\Services\reviews\UnavailableReviewEmotionAnalyser;
use App\Services\shared\SceneAllowance;
use Closure;
use Illuminate\Auth\SessionGuard;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Connection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Queue\QueueManager;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Symfony\Component\HttpFoundation\Response;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->letTheQueueWorkerWaitForSqlite();
        $this->app->scoped(PortalSessionManager::class);
        $this->app->bind(ReviewEmotionAnalyser::class, function (): ReviewEmotionAnalyser {
            $configured = config('services.typesafe.api_key');
            $key = is_string($configured) ? trim($configured) : '';

            return preg_match('/^[!-~]+$/D', $key)
                ? new JevReviewEmotionAnalyser($key)
                : new UnavailableReviewEmotionAnalyser;
        });
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // The last step of Google sign-in can try the same passwords as the form, so the two count together (ADR 0057).
        RateLimiter::for('portal-login', fn (Request $request): Limit => Limit::perMinute((int) config('auth.portal_login_per_minute', 10))
            ->by($request->ip().'|'.($request->is('api/customers/google/login') ? 'api/customers/login' : $request->path())));
        // POST /api/customers/register: each attempt costs a password hash and can send an email, so
        // attempts are capped per IP, failed ones included (#243). The form says the 429 in words of its own.
        RateLimiter::for('customer-register', function (Request $request): array {
            $tooMany = $this->tooMany('Too many registration attempts. Try again later.');

            return [
                Limit::perMinute((int) config('auth.customer_register_per_minute'))
                    ->by('customer-register:minute:'.$request->ip())
                    ->response($tooMany),
                Limit::perHour((int) config('auth.customer_register_per_hour'))
                    ->by('customer-register:hour:'.$request->ip())
                    ->response($tooMany),
            ];
        });
        // Pages that ask for an account email (an activation link, #383, or a password link, #384): per
        // IP. The limit per address is AccountEmailLimit, which must not show in the answer.
        RateLimiter::for('account-email', $this->accountEmailLimits(...));
        // PUT /api/customers/profile (#385): only a save with another email asks for one.
        RateLimiter::for('email-change', function (Request $request): Limit|array {
            $email = $request->input('email');
            $customer = $request->user();
            if (! is_string($email) || $customer->hasEmail($email)) {
                return Limit::none();
            }

            return [
                Limit::perHour((int) config('auth.email_changes_per_account'))
                    ->by('email-change:'.$customer->id)
                    ->response($this->tooMany(AccountEmailLimit::TOO_MANY)),
                ...$this->accountEmailLimits($request),
            ];
        });
        // Pages that open an emailed one-time link. The token cannot be guessed; this only bounds the work.
        RateLimiter::for('account-link', fn (Request $request): Limit => Limit::perMinute((int) config('auth.account_link_requests_per_minute'))
            ->by('account-link:'.$request->ip())
            ->response($this->tooMany('Too many attempts. Try again later.')));
        Auth::extend('portal_session', function ($app, string $name, array $config): SessionGuard {
            $guard = new SessionGuard(
                $name,
                Auth::createUserProvider($config['provider'] ?? null),
                $app->make(PortalSessionManager::class)->store($name),
                rehashOnLogin: $app['config']->get('hashing.rehash_on_login', true),
                timeboxDuration: $app['config']->get('auth.timebox_duration', 200000),
                hashKey: $app['config']->get('app.key'),
            );
            $guard->setCookieJar($app['cookie']);
            $guard->setDispatcher($app['events']);
            $guard->setRequest($app->refresh('request', $guard, 'setRequest'));

            return $guard;
        });
        Auth::viaRequest('portal-browser', function (Request $request) {
            $scope = $request->attributes->get('portal.scope');

            return $scope && $request->hasSession() ? Auth::guard($scope)->user() : null;
        });
        // POST /api/chat: guests included, so the key is the IP. The body
        // carries the error_code the chat window reads (src/assistant/chat.ts).
        RateLimiter::for('chat', function (Request $request): Limit {
            return Limit::perMinute((int) config('services.chatbot.per_minute', 10))
                ->by('chat:'.$request->ip())
                ->response(fn (Request $request, array $headers) => response()->json([
                    'error_code' => 'rate_limited',
                    'message' => ChatbotController::RATE_LIMITED_MESSAGE,
                ], 429, $headers));
        });
        // POST /api/scene/customer-edit: every call is a billed image
        // generation. The answer carries the error_code the scene editor
        // reads (src/room/scenes.ts, sceneError).
        RateLimiter::for(SceneAllowance::CUSTOMER_LIMITER, fn (Request $request): array => $this->sceneLimits(
            SceneAllowance::CUSTOMER_LIMITER,
            $request,
            'customer_edit_per_minute',
            5,
            'customer_edit_per_day',
            5,
        ));
        // GET /api/customers/scene/customer-edits («توليداتي السابقة»): read on every editor open
        // and after every generation. Plain `throttle:30,1` keys on the user alone
        // (ThrottleRequests::resolveRequestSignature), so the themes and used-in-order routes share
        // one budget; a named limiter keeps these reads off it. The route requires a customer.
        RateLimiter::for('scene-customer-edit-list', fn (Request $request): Limit => Limit::perMinute(
            (int) config('services.scene.customer_edit_list_per_minute'),
        )->by((string) $request->user()->id));
        // POST /api/customers/restorations, its corners and its repeat (#414): opening a phone photo takes a
        // second, also for one that is refused, and a repeat is free. The limit per day is RestorationService's.
        RateLimiter::for('restorations', fn (Request $request): Limit => Limit::perMinute((int) config('services.mosaic.per_minute'))
            ->by('restorations:'.$request->user()->id)
            ->response(fn (Request $request, array $headers): Response => (new RestorationRefused('rate_limited', 429, headers: $headers))->getResponse()));
        // Staff marketing scenes (direct and branch request routes) share one budget per user.
        RateLimiter::for(SceneAllowance::LIMITER, fn (Request $request): array => $this->sceneLimits(
            SceneAllowance::LIMITER,
            $request,
            'staff_per_minute',
            5,
            'staff_per_day',
            60,
        ));

        require base_path('routes/channels.php');
    }

    /**
     * SQLite only. Laravel's database queue reads the next job and then updates it, in one transaction. SQLite refuses
     * that update at once while a request is writing, and Laravel then fails the job before its first
     * attempt (ADR 0054). So a worker with a job takes the write lock first and waits for it, and does so
     * without refusing anybody who has read and is about to write (PoliteSqliteConnection). Not
     * every request does: a portal request is one transaction from start to finish, and all of them would
     * wait in a line. BootstrapPortalSession decides which ones do.
     * Not in config/database.php, where `php artisan config:cache` would keep the value for requests.
     */
    private function letTheQueueWorkerWaitForSqlite(): void
    {
        // `queue:listen` starts one of these for each job.
        if ($this->app->runningConsoleCommand('queue:work')) {
            config([
                // For a worker without the connection below, which takes more than this lock.
                'database.connections.sqlite.transaction_mode' => 'IMMEDIATE',
                'database.connections.sqlite.busy_timeout' => 5000,
            ]);
            Connection::resolverFor('sqlite', fn (...$connection) => new PoliteSqliteConnection(...$connection));
            $this->callAfterResolving('queue', fn (QueueManager $queue) => $queue->addConnector('database', fn () => new PatientDatabaseConnector($this->app['db'])));
        }
    }

    /** @return array<int, Limit> */
    private function accountEmailLimits(Request $request): array
    {
        return [
            Limit::perMinute((int) config('auth.account_email_requests_per_minute'))
                ->by('account-email:minute:'.$request->ip())
                ->response($this->tooMany(AccountEmailLimit::TOO_MANY)),
            Limit::perHour((int) config('auth.account_email_requests_per_hour'))
                ->by('account-email:hour:'.$request->ip())
                ->response($this->tooMany(AccountEmailLimit::TOO_MANY)),
        ];
    }

    /** @return Closure(Request, array<string, int>): JsonResponse */
    private function tooMany(string $message): Closure
    {
        return fn (Request $request, array $headers): JsonResponse => response()->json([
            'error_code' => 'rate_limited',
            'message' => $message,
        ], 429, $headers);
    }

    /**
     * Scene generation is billed per image. The 429 answer carries the error_code the scene
     * pages read (the site's src/room/scenes.ts and the staff MarketingScenePage). Only the limit of the
     * day brings the `allowance`, with the time of the next picture.
     *
     * @return array<int, Limit>
     */
    private function sceneLimits(string $limiter, Request $request, string $perMinuteKey, int $perMinute, string $perDayKey, int $perDay): array
    {
        $key = (string) ($request->user()?->id ?? $request->ip());
        $tooMany = $this->tooMany(SceneController::RATE_LIMITED_MESSAGE);

        return [
            Limit::perMinute((int) config('services.scene.'.$perMinuteKey, $perMinute))
                ->by('minute:'.$key)
                ->response($tooMany),
            Limit::perDay((int) config('services.scene.'.$perDayKey, $perDay))
                ->by('day:'.$key)
                ->response(fn (Request $request, array $headers): JsonResponse => response()->json([
                    ...$tooMany($request, $headers)->getData(true),
                    'allowance' => SceneAllowanceResource::make(app(SceneAllowance::class)->of($limiter, $request))->resolve(),
                ], 429, $headers)),
        ];
    }
}
