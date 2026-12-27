<?php

use App\Http\Controllers\customers\VisualSearchController;
use App\Http\Middleware\BootstrapPortalSession;
use App\Http\Middleware\EnsureUserHasActor;
use App\Http\Middleware\PortalCsrf;
use App\Http\Middleware\PortalProtectedRequests;
use App\Http\Middleware\RefuseUnreadableRequest;
use App\Http\Middleware\RejectScanToken;
use App\Services\restorations\UprightPhoto;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Database\ConcurrencyErrorDetector;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Exceptions\PostTooLargeException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Route;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/Api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        then: fn () => Route::prefix('sanctum')->group(base_path('routes/PortalCsrf.php')),
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->trustProxies(headers: Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_HOST | Request::HEADER_X_FORWARDED_PORT | Request::HEADER_X_FORWARDED_PROTO);
        $middleware->prependToPriorityList([
            AuthenticatesRequests::class,
            ThrottleRequests::class,
        ], PortalProtectedRequests::class);
        $middleware->prependToPriorityList(ThrottleRequests::class, BootstrapPortalSession::class);
        $middleware->prependToPriorityList(PortalProtectedRequests::class, AddQueuedCookiesToResponse::class);
        $middleware->prependToPriorityList(AddQueuedCookiesToResponse::class, EncryptCookies::class);
        $middleware->redirectGuestsTo(function (Request $request): ?string {
            if ($request->is('api/*') || $request->expectsJson()) {
                return null;
            }

            return '/login';
        });
        $middleware->api(append: RefuseUnreadableRequest::class);
        $middleware->alias([
            'actor' => EnsureUserHasActor::class,
            'reject-personal-access-token' => RejectScanToken::class,
            'portal-protected' => PortalProtectedRequests::class,
            'portal-csrf' => PortalCsrf::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // A photo above post_max_size never reaches the controller.
        $exceptions->render(function (PostTooLargeException $exception, Request $request) {
            return match (true) {
                $request->is('api/visual-search') => VisualSearchController::fileTooLargeResponse(),
                $request->is('api/customers/restorations', 'api/customers/restoration-requests') => UprightPhoto::tooLarge()->getResponse(),
                default => null,
            };
        });
        // A record that is not there, in the words that every other route has. Laravel's own name the model's class.
        $exceptions->render(function (NotFoundHttpException $exception, Request $request) {
            return $request->is('api/*') && $exception->getPrevious() instanceof ModelNotFoundException
                ? response()->json(['message' => 'Resource not found.'], 404)
                : null;
        });
        // The paired phone has no session, whose middleware says this for everybody else (BootstrapPortalSession).
        $busy = fn (Throwable $exception): bool => request()->is('api/pos/phone', 'api/pos/phone/*', 'api/pos/phone-pairings')
            && (new ConcurrencyErrorDetector)->causedByConcurrencyError($exception);
        // Written down, it would name whose phone it is, and that waits for the same writer once more.
        $exceptions->dontReportWhen($busy);
        $exceptions->render(fn (QueryException $exception): ?JsonResponse => $busy($exception)
            ? response()->json(['message' => 'The store is busy. Try again shortly.'], 503)->header('Retry-After', '1')
            : null);
        $exceptions->render(function (AuthenticationException $exception, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json([
                    'message' => 'Unauthenticated.',
                ], 401);
            }

            return null;
        });
    })->create();
