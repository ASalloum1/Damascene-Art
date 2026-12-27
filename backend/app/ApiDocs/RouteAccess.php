<?php

namespace App\ApiDocs;

use App\Http\Middleware\AuthenticatePhoneScanner;
use App\Http\Middleware\BootstrapPortalSession;
use App\Http\Middleware\CustomerRegistrationGate;
use App\Http\Middleware\EnsureUserHasActor;
use App\Http\Middleware\PortalCsrf;
use App\Http\Middleware\PortalProtectedRequests;
use App\Http\Middleware\RefuseUnreadableRequest;
use App\Http\Middleware\RejectScanToken;
use Illuminate\Auth\Middleware\Authenticate;
use Illuminate\Cache\RateLimiter;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Routing\Middleware\ValidateSignature;
use Illuminate\Routing\Route;
use Illuminate\Routing\Router;
use Illuminate\Support\Arr;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Reads who may call a route from the middleware in front of it.
 */
final class RouteAccess
{
    /** Sign-in as it is (ADR 0014): one browser session for customers, another for staff. */
    public const SCHEMES = [
        'customerSession' => [
            'type' => 'apiKey', 'in' => 'cookie', 'name' => 'damascene_customer_session',
            'description' => 'The browser session of the customer site. It is an HttpOnly cookie, so the browser sends it and no script can read it.',
        ],
        'staffSession' => [
            'type' => 'apiKey', 'in' => 'cookie', 'name' => 'damascene_staff_session',
            'description' => 'The browser session of the staff panels. It is separate from the customer session, so one browser can hold both.',
        ],
        'csrfToken' => [
            'type' => 'apiKey', 'in' => 'header', 'name' => 'X-XSRF-TOKEN',
            'description' => 'Every request that changes something repeats the value of the `XSRF-CUSTOMER` or `XSRF-STAFF` cookie here. The cookie comes with the session.',
        ],
        'scannerKey' => [
            'type' => 'http', 'scheme' => 'bearer',
            'description' => 'The device key of a phone that was paired with a branch as a barcode scanner. It opens the scanner routes and nothing else.',
        ],
    ];

    private const ACTORS = [
        'customers' => 'A signed-in customer.',
        'admin' => 'A signed-in admin.',
        'store-manager' => 'The signed-in manager of a branch.',
        'online-manager' => 'The signed-in manager of the online store.',
        'staff' => 'Any signed-in member of the staff: an admin, a branch manager or the online manager.',
    ];

    /** Routes of the whole staff whose own code then refuses a part of it. */
    private const NARROWER = [
        'api/staff/support-conversations*' => 'A signed-in admin or the signed-in manager of the online store.',
        'api/staff/scene/marketing/{draft}/save' => 'A signed-in admin or the signed-in manager of the online store.',
    ];

    public function __construct(
        private Router $router,
        private RateLimiter $limiter,
        private Refusals $refusals,
    ) {}

    /** @throws RuntimeException for a middleware this class does not know, so no gate goes unmentioned */
    public function of(Route $route): Access
    {
        $changes = $route->methods()[0] !== 'GET';
        $who = 'Anyone.';
        $limit = $session = null;
        $security = $parameters = $refusals = [];
        foreach ($this->router->gatherRouteMiddleware($route) as $middleware) {
            [$class, $argument] = [Str::before($middleware, ':'), Str::contains($middleware, ':') ? Str::after($middleware, ':') : null];
            switch ($class) {
                case EncryptCookies::class:
                case AddQueuedCookiesToResponse::class:
                case SubstituteBindings::class:
                case RefuseUnreadableRequest::class: // on every route, so the introduction says it once
                    break;
                case Authenticate::class:
                    $refusals[] = new Refusal(401, ['Unauthenticated.']);
                    break;
                case CustomerRegistrationGate::class:
                    $argument = 'customer';
                    $refusals = [...$refusals, ...$this->refusals->of(PortalCsrf::class, 'handle')];
                    // It runs the customer session itself.
                case BootstrapPortalSession::class:
                    $who = $argument === 'customer'
                        ? 'Anyone, from a page of the customer site. No account is needed.'
                        : 'Anyone, from a page of the staff panels. No account is needed.';
                    // no break
                case PortalProtectedRequests::class:
                    $session = $argument;
                    $refusals = [...$refusals, ...$this->refusals->of($class, 'handle'), ...$this->refusals->of(BootstrapPortalSession::class, 'handle')];
                    break;
                case PortalCsrf::class:
                    $refusals = [...$refusals, ...($changes ? $this->refusals->of($class, 'handle') : [])];
                    break;
                case RejectScanToken::class:
                    $refusals = [...$refusals, ...$this->refusals->of($class, 'handle')];
                    break;
                case EnsureUserHasActor::class:
                    $who = self::ACTORS[$argument] ?? throw new RuntimeException("The API reference has no words for the role «{$argument}».");
                    $refusals = [...$refusals, ...$this->refusals->of($class, 'handle')];
                    break;
                case AuthenticatePhoneScanner::class:
                    $who = 'A phone that was paired with a branch as a barcode scanner.';
                    $security = [['scannerKey' => []]];
                    $refusals = [...$refusals, ...$this->refusals->of($class, 'handle')];
                    break;
                case ValidateSignature::class:
                    $who = 'Anyone who holds the signed link, which the server makes and which ends after a while.';
                    $parameters = [
                        ['name' => 'expires', 'in' => 'query', 'required' => true, 'description' => 'When the link ends, as a Unix time.', 'schema' => ['type' => 'integer']],
                        ['name' => 'signature', 'in' => 'query', 'required' => true, 'description' => 'The server’s signature over the whole address.', 'schema' => ['type' => 'string']],
                    ];
                    $refusals[] = new Refusal(403, ['Invalid signature.']);
                    break;
                case ThrottleRequests::class:
                    [$limit, $refusal] = $this->rateLimit((string) $argument);
                    $refusals[] = $refusal;
                    break;
                default:
                    throw new RuntimeException("The API reference does not know the middleware {$class} of «{$route->uri()}».");
            }
        }
        $who = array_find(self::NARROWER, fn (string $narrower, string $uri): bool => Str::is($uri, $route->uri())) ?? $who;
        if ($session) {
            // The CSRF route starts the session, so it needs none.
            $starts = Str::endsWith($route->uri(), 'csrf-cookie');
            $security = $starts ? [] : [[$session.'Session' => []] + ($changes ? ['csrfToken' => []] : [])];
        }

        return new Access($who, $limit, $security, $parameters, $refusals);
    }

    /** @return array{string, Refusal} the limit in words, and what the server answers past it */
    private function rateLimit(string $argument): array
    {
        if (preg_match('/^(\d+),(\d+)$/', $argument, $parts)) {
            return [$this->atMost([new Limit('', (int) $parts[1], 60 * (int) $parts[2])]), new Refusal(429, ['Too Many Attempts.'])];
        }
        $request = Request::create('/');
        $request->setUserResolver(fn (): object => new class
        {
            public int $id = 0;

            public function hasEmail(): bool
            {
                return false;
            }
        });
        $request->merge(['email' => 'new@example.com']);
        $limits = array_values(Arr::wrap(($this->limiter->limiter($argument) ?? throw new RuntimeException("There is no rate limit «{$argument}»."))($request)));
        $answer = $limits[0]->responseCallback ? ($limits[0]->responseCallback)($request, [])->getData(true) : ['message' => 'Too Many Attempts.'];

        return [$this->atMost($limits), new Refusal(429, [$answer['message']], Arr::except($answer, 'message'))];
    }

    /** @param  list<Limit>  $limits */
    private function atMost(array $limits): string
    {
        $words = array_map(fn (Limit $limit): string => $limit->maxAttempts.' '.match ($limit->decaySeconds) {
            60 => 'a minute', 3600 => 'an hour', 86400 => 'a day', default => "every {$limit->decaySeconds} seconds",
        }, $limits);

        return '**Limit:** at most '.implode(' and ', array_unique($words)).'.';
    }
}
