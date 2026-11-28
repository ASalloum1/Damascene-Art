<?php

namespace App\Http\Middleware;

use App\Auth\PortalResponseRollback;
use App\Auth\PortalSessionManager;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;
use Symfony\Component\HttpFoundation\Response;

class BootstrapPortalSession
{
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
        $manager = app(PortalSessionManager::class);
        $manager->reset($scope);
        Auth::forgetGuards();
        $store = $manager->store($scope);
        $bootstrap = $request->routeIs('customers.csrf-cookie', 'staff.csrf-cookie');
        try {
            [$response, $issueCookies, $ended, $minutes] = DB::transaction(function () use ($request, $next, $scope, $store, $bootstrap): array {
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
                if ($response->getStatusCode() >= 500) {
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
                    $store->save();
                    if (! $handler->saved()) {
                        throw new \RuntimeException('Portal session could not be persisted.');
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
            });
        } catch (PortalResponseRollback $exception) {
            return $exception->response;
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
}
