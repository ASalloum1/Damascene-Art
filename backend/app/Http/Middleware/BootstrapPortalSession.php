<?php

namespace App\Http\Middleware;

use App\Auth\PortalRenewalBusy;
use App\Auth\PortalResponseRollback;
use App\Auth\PortalSessionManager;
use Closure;
use Illuminate\Database\ConcurrencyErrorDetector;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;
use Symfony\Component\HttpFoundation\Response;

class BootstrapPortalSession
{
    /** Requests that change nothing, although their method could. Each list names routes as `route:list` does. */
    private const ONLY_READ = [
        'api/customers/checkout/quote',
        'api/customers/password-reset/check',
        'api/customers/broadcasting/auth',
        'api/staff/broadcasting/auth',
    ];

    /** Requests that wait for another service. They only read, and a transaction around them would hold the database too. */
    private const WAITS_FOR_A_SERVICE = [
        'api/customers/scene/themes',
        'api/staff/scene/themes',
        'api/customers/chat',
    ];

    /**
     * Requests without a transaction around them: each commits its own changes, and does what can take
     * seconds, such as waiting for Google (ADR 0057) or opening a large photo (ADR 0060), or minutes, such as
     * drawing a scene (ADR 0054), outside of it.
     */
    private const COMMITS_ITSELF = [
        'api/customers/scene/customer-edit',
        'api/staff/scene/marketing',
        'api/store-manager/product-requests/{productRequest}/scene',
        'api/customers/restorations',
        'api/customers/restoration-requests',
        'api/customers/google/verify',
        'api/customers/profile/photo/google',
        'api/staff/scene/marketing/{draft}/save',
        'api/admin/product-requests/{productRequest}/review',
        'api/online-manager/product-requests/{productRequest}/review',
    ];

    /** SQLite only: pages that also save something while they answer, such as the first notices of a new branch. */
    private const PAGES_THAT_WRITE = [
        'api/admin/notifications',
        'api/store-manager/notifications',
        'api/admin/products/{product}/images',
        'api/online-manager/products/{product}/images',
        'api/store-manager/products/{product}/images',
        'api/store-manager/return-orders',
    ];

    public function handle(Request $request, Closure $next, string $scope): Response
    {
        if (! EnsureFrontendRequestsAreStateful::fromFrontend($request)) {
            if ($request->isMethod('GET') && $request->is('api/*/me') && ! $request->headers->has('Origin') && ! $request->headers->has('Referer')) {
                return response()->json(['message' => 'Unauthenticated.'], 401);
            }

            return response()->json(['message' => 'Forbidden.'], 403);
        }
        if ($request->bearerToken()) {
            return response()->json(['message' => 'This credential is not allowed.'], 403);
        }
        foreach (array_keys($request->cookies->all()) as $name) {
            if (str_starts_with($name, 'remember_')) {
                $request->cookies->remove($name);
            }
        }
        $connection = DB::connection();
        $sessionConnection = config('session.connection') ?: $connection->getName();
        if ($sessionConnection !== $connection->getName()) {
            return response()->json(['message' => 'Session storage is unavailable.'], 503)->header('Retry-After', '1');
        }
        $manager = app(PortalSessionManager::class);
        $manager->reset($scope);
        Auth::forgetGuards();
        $store = $manager->store($scope);
        $bootstrap = $request->routeIs('customers.csrf-cookie', 'staff.csrf-cookie');
        $route = $request->route()->uri();
        $commitsItself = $request->isMethod('POST') && in_array($route, self::COMMITS_ITSELF, true)
            || in_array($route, self::WAITS_FOR_A_SERVICE, true);
        $onlyReads = in_array($route, self::ONLY_READ, true)
            || $request->isMethodSafe() && ! $bootstrap && ! in_array($route, self::PAGES_THAT_WRITE, true);
        // SQLite only: a request reads its session before it writes, and SQLite refuses such a write at once while anybody
        // else, such as the queue worker, is writing. So every request that writes, a new one too, takes the write lock
        // before its first read and waits for it (ADR 0054). It keeps everybody else waiting until it commits.
        $locksFirst = ! $onlyReads && ! $commitsItself;
        $startingLevel = $connection->transactionLevel();
        try {
            $execute = function () use ($request, $next, $scope, $store, $bootstrap, $locksFirst, $onlyReads, $connection, $commitsItself): array {
                if ($locksFirst && $connection->getDriverName() === 'sqlite') { // SQLite only
                    $connection->table(config('session.table'))->where('id', $request->cookies->get($store->getName()))
                        ->where('scope', $scope)->whereNull('user_id')->update(['last_activity' => DB::raw('last_activity')]);
                }
                $store->setId($request->cookies->get($store->getName()));
                $store->start();
                $handler = $store->getHandler();
                if ($bootstrap && ! $handler->hasLoadedSession()) {
                    $store->setId(null);
                    $handler->allowNewGuest($store->getId());
                }
                $request->setLaravelSession($store);
                $request->attributes->set('portal.scope', $scope);
                $response = $next($request);
                if ($response->getStatusCode() >= 500 && ! $commitsItself) {
                    throw new PortalResponseRollback($response);
                }
                $ended = $request->attributes->get('portal.ended', false);
                $issued = $request->attributes->get('portal.issued', false);
                $activity = ! $ended && ! $issued && $request->attributes->get('portal.protected', false)
                    && $response->getStatusCode() < 400 && $request->user()
                    && $request->header('X-Portal-Activity') !== 'passive'
                    && ! $request->is('api/customers/cart-summary');
                if ($activity) {
                    $handler->prepareRenewal();
                }
                $issueCookies = ! $ended && ($bootstrap || $issued || ($activity && $handler->renewsCookie()));
                if ($bootstrap || $issued || $activity) {
                    try {
                        $store->save();
                    } catch (\Throwable $exception) {
                        if ($activity && $onlyReads && $connection->getDriverName() === 'sqlite' // SQLite only
                            && (new ConcurrencyErrorDetector)->causedByConcurrencyError($exception)) {
                            throw new PortalRenewalBusy($response);
                        }
                        if (! $commitsItself) {
                            throw $exception;
                        }
                        Log::warning('BootstrapPortalSession.handle: session renewal failed after domain action.', [
                            'scope' => $scope, 'user_id' => $request->user()?->id, 'exception' => $exception::class,
                        ]);
                        $issueCookies = false;
                    }
                    if (! $handler->saved() && ! $commitsItself) {
                        throw new \RuntimeException('Portal session could not be persisted.');
                    }
                    if (! $handler->saved()) {
                        $issueCookies = false;
                    }
                }
                $minutes = $request->attributes->get('portal.cookie_minutes', 0);
                if ($activity && $handler->renewsCookie()) {
                    $minutes = $handler->renewalMinutes();
                }
                if ($bootstrap && $handler->cookieExpiry()) {
                    $minutes = max(1, (int) ceil(now()->diffInSeconds($handler->cookieExpiry(), false) / 60));
                }

                return [$response, $issueCookies, $ended, $minutes];
            };
            [$response, $issueCookies, $ended, $minutes] = $commitsItself ? $execute() : $connection->transaction($execute);
        } catch (PortalRenewalBusy $exception) {
            // SQLite refuses only a request's first write this way, so the page had written nothing and its answer
            // stands. The renewal alone is repeated, and it changes nothing if the session has ended since.
            $renewed = $startingLevel === 0 ? $this->renewAgain($store) : null;
            if ($renewed === null) {
                return response()->json(['message' => 'Session storage is busy.'], 503)->header('Retry-After', '1');
            }
            if (! $renewed) {
                return response()->json(['message' => 'Unauthenticated.'], 401);
            }
            $response = $exception->response;
            $ended = false;
            $issueCookies = $store->getHandler()->renewsCookie();
            $minutes = $issueCookies ? $store->getHandler()->renewalMinutes() : 0;
        } catch (PortalResponseRollback $exception) {
            return $exception->response;
        } catch (\Throwable $exception) {
            if ($startingLevel === 0 && $connection->transactionLevel() === 0 && $connection->getPdo()->inTransaction()) {
                $connection->getPdo()->rollBack();
            }
            if ((new ConcurrencyErrorDetector)->causedByConcurrencyError($exception)) {
                return response()->json(['message' => 'Session storage is busy.'], 503)->header('Retry-After', '1');
            }
            throw $exception;
        }
        if ($issueCookies || $ended) {
            $secure = config('session.secure') ?? $request->isSecure();
            $domain = config('session.domain');
            $response->headers->setCookie(Cookie::make($store->getName(), $ended ? '' : $store->getId(), $ended ? -2628000 : $minutes, '/', $domain, $secure, true, false, 'lax'));
            $response->headers->setCookie(Cookie::make('XSRF-'.strtoupper($scope), $ended ? '' : $store->token(), $ended ? -2628000 : $minutes, '/', $domain, $secure, false, false, 'lax'));
        }
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    /**
     * SQLite only: now that nothing is read before it, this write waits for the other writer (`busy_timeout`).
     *
     * @return ?bool false when the session has ended, null when SQLite is still busy
     */
    private function renewAgain(Store $store): ?bool
    {
        try {
            $store->save();

            return $store->getHandler()->saved();
        } catch (QueryException $exception) {
            if (! (new ConcurrencyErrorDetector)->causedByConcurrencyError($exception)) {
                throw $exception;
            }

            return null;
        }
    }
}
