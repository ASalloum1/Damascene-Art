<?php

namespace App\Http\Middleware;

use App\Auth\PortalAdmissionBusy;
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
    /** Requests that change nothing, although their method could. */
    private const ONLY_READ = [
        'api/customers/checkout/quote',
        'api/customers/password-reset/check',
        'api/customers/broadcasting/auth',
        'api/staff/broadcasting/auth',
    ];

    /** Pages that wait for another service. They only read, and a transaction around them would hold the database too. */
    private const WAITS_FOR_A_SERVICE = [
        'api/customers/scene/themes',
        'api/staff/scene/themes',
    ];

    /**
     * Requests without a transaction around them: each commits its own changes, and does what can take
     * seconds, such as waiting for Google (ADR 0057) or opening a large photo (ADR 0060), or minutes, such as
     * drawing a scene (ADR 0054), outside of it.
     */
    private const COMMITS_ITSELF = [
        'api/customers/scene/customer-edit',
        'api/staff/scene/marketing',
        'api/store-manager/product-requests/*/scene',
        'api/customers/restorations',
        'api/customers/restoration-requests',
        'api/customers/google/verify',
        'api/customers/profile/photo/google',
        'api/staff/scene/marketing/*/save',
        'api/admin/product-requests/*/review',
        'api/online-manager/product-requests/*/review',
    ];

    /**
     * SQLite only: staff requests that take the write lock too. Two places press on the same pieces of an order, and the second has to
     * read what the first did instead of being refused (ADR 0064). Name a new one here once it does the same.
     */
    private const STAFF_LOCKS_FIRST = [
        'api/*/order-fulfillment-tasks/*/handoff',
        'api/*/order-fulfillment-tasks/*/undo-handoff',
        'api/*/order-fulfillment-tasks/*/shortage',
        'api/online-manager/orders/*/allocations/*/receive',
        'api/online-manager/orders/*/allocations/*/replace',
        'api/online-manager/orders/*/cancel',
        'api/*/transfers/*/*',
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
        $commitsItself = $request->isMethod('POST') && $request->is(self::COMMITS_ITSELF) || $request->isMethodSafe() && $request->is(self::WAITS_FOR_A_SERVICE);
        $onlyReads = $request->isMethodSafe() || $request->is(self::ONLY_READ);
        // SQLite only: every other request reads its session before it writes, and SQLite refuses such a write at once while
        // anybody else, such as the queue worker, is writing (ADR 0054). So a customer's request that writes takes
        // the write lock before the first read and waits for it. A new one does too, unless it is named above.
        $locksFirst = $bootstrap || $request->isMethod('POST') && $request->is('api/staff/login', ...self::STAFF_LOCKS_FIRST)
            || $scope === 'customer' && ! $onlyReads && ! $commitsItself;
        $startingLevel = $connection->transactionLevel();
        $attempt = 0;
        while (true) {
            try {
                $execute = function () use ($request, $next, $scope, $store, $bootstrap, $locksFirst, $onlyReads, $connection, $commitsItself): array {
                    if ($locksFirst && $connection->getDriverName() === 'sqlite') { // SQLite only
                        try {
                            $connection->table(config('session.table'))->where('id', $request->cookies->get($store->getName()))
                                ->where('scope', $scope)->whereNull('user_id')->update(['last_activity' => DB::raw('last_activity')]);
                        } catch (QueryException $exception) {
                            if ((new ConcurrencyErrorDetector)->causedByConcurrencyError($exception)) {
                                throw new PortalAdmissionBusy('Session storage is busy.', previous: $exception);
                            }
                            throw $exception;
                        }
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
                break;
            } catch (PortalAdmissionBusy $exception) {
                if ($connection->transactionLevel() !== $startingLevel || ++$attempt >= 3) {
                    return response()->json(['message' => 'Session storage is busy.'], 503)->header('Retry-After', '1');
                }
                usleep(50000 * $attempt);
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
                break;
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
        for ($attempt = 2; $attempt <= 3; $attempt++) {
            try {
                $store->save();

                return $store->getHandler()->saved();
            } catch (QueryException $exception) {
                if (! (new ConcurrencyErrorDetector)->causedByConcurrencyError($exception)) {
                    throw $exception;
                }
            }
        }

        return null;
    }
}
