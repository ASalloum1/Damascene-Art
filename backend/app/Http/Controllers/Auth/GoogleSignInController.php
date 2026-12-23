<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Concerns\OpensPortalSessions;
use App\Http\Controllers\Controller;
use App\Models\GoogleSignInAttempt;
use App\Models\User;
use App\Services\Auth\Google\GoogleAccounts;
use App\Services\Auth\Google\GoogleClient;
use App\Services\Auth\Google\GoogleIdentity;
use App\Services\Auth\Google\GooglePicture;
use App\Services\Auth\Google\GoogleSignInRefused;
use App\Support\Storefront;
use GuzzleHttp\Psr7\Uri;
use GuzzleHttp\Psr7\UriComparator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Str;

/**
 * «الدخول عبر Google» (ADR 0057). The button calls start(). The page that Google sends the customer
 * back to calls verify(), which only talks with Google, and then login(), which opens the account.
 * They are two requests because one that waits for Google must not hold the database.
 */
class GoogleSignInController extends Controller
{
    use OpensPortalSessions;

    /** Which browser pressed the button. Longer than an attempt lives, and renewed by every press. */
    private const BROWSER_COOKIE = 'damascene_google_browser';

    private const BROWSER_COOKIE_MINUTES = 30;

    private const REFUSALS = [
        GoogleSignInRefused::OFF => [404, 'Google sign-in is not set up.'],
        GoogleSignInRefused::EXPIRED => [410, 'This Google sign-in was used or has expired.'],
        GoogleSignInRefused::EMAIL_UNVERIFIED => [403, 'Google has not verified the email of this account.'],
        GoogleSignInRefused::UNAVAILABLE => [503, 'Google did not confirm the sign-in.'],
    ];

    public function __construct(
        private readonly GoogleClient $google,
        private readonly GoogleAccounts $accounts,
        private readonly GooglePicture $picture,
    ) {}

    /** What the sign-in pages offer besides the email with its password. */
    public function options(): JsonResponse
    {
        return response()->json(['data' => ['google' => $this->google->isConfigured()]]);
    }

    public function start(Request $request): JsonResponse
    {
        return $this->answer(function () use ($request): JsonResponse {
            // Google returns the customer to the site's own address. Opened from another one, the site
            // would miss this browser's cookie there.
            if (UriComparator::isCrossOrigin(new Uri((string) $request->headers->get('Origin')), new Uri(Storefront::url()))) {
                return response()->json(['message' => 'Open the site from its own address.', 'code' => 'wrong_address', 'url' => Storefront::url('login')], 409);
            }
            $browser = self::browser($request) ?: Str::random(40);
            $state = Str::random(40);
            $attempt = GoogleSignInAttempt::begin($browser, $request->boolean('remember'), $state);
            Cookie::queue(Cookie::make(self::BROWSER_COOKIE, $browser, self::BROWSER_COOKIE_MINUTES, '/api/customers/google',
                config('session.domain'), config('session.secure') ?? $request->isSecure(), true, false, 'lax'));

            return response()->json(['data' => ['url' => $this->google->signInUrl(
                $state, $attempt->nonce, $attempt->code_verifier, $request->getPreferredLanguage(['ar', 'en']),
            )]]);
        }, 'GoogleSignInController.start');
    }

    /** Runs outside BootstrapPortalSession's transaction, because it waits for Google. */
    public function verify(Request $request): JsonResponse
    {
        return $this->answer(function () use ($request): JsonResponse {
            $attempt = GoogleSignInAttempt::answered(self::browser($request), self::text($request, 'state'))
                ?? throw new GoogleSignInRefused(GoogleSignInRefused::EXPIRED);
            $attempt->prove($this->google->identity(self::text($request, 'code'), $attempt->code_verifier, $attempt->nonce));

            return response()->json(['data' => ['status' => 'verified']]);
        }, 'GoogleSignInController.verify');
    }

    public function login(Request $request): JsonResponse
    {
        return $this->answer(function () use ($request): JsonResponse {
            $attempt = GoogleSignInAttempt::take(self::browser($request), self::text($request, 'state'))
                ?? throw new GoogleSignInRefused(GoogleSignInRefused::EXPIRED);
            $google = $attempt->provenIdentity();
            $account = $this->accounts->linkedTo($google);
            if ($current = Auth::guard('customer')->user()) {
                return $current->is($account) ? $this->identity($request, $current, 'customer') : $this->alreadySignedIn();
            }

            return $account
                ? $this->openWithGoogle($request, $account, $google, $attempt->remember)
                : $this->firstSignIn($request, $google, $attempt->remember);
        }, 'GoogleSignInController.login');
    }

    /** No account here is linked to this Google account yet. */
    private function firstSignIn(Request $request, GoogleIdentity $google, bool $remember): JsonResponse
    {
        $owner = User::whoseEmailIs($google->email)->lockForUpdate()->first();
        if (! $owner && $google->ownsEmail && $account = $this->accounts->create($google) ?? $this->accounts->linkedTo($google)) {
            return $this->openWithGoogle($request, $account, $google, $remember);
        }
        // Why the account stays closed is told only to its owner, and Google vouches for that or not.
        if ($owner && $google->ownsEmail && ! $owner->isWaitingForActivation() && $refusal = $this->signInRefusal($owner, 'customer')) {
            return $refusal;
        }

        // #391 links the account here, after its password or an emailed link. Until then nothing changes.
        return response()->json(['message' => 'Sign in with your email and password.', 'code' => 'use_password'], 409);
    }

    /** Every way in with Google ends here. */
    private function openWithGoogle(Request $request, User $account, GoogleIdentity $google, bool $remember): JsonResponse
    {
        if (! $this->signInRefusal($account, 'customer')) {
            $this->picture->note($account, $google->picture);
        }

        return $this->openSession($request, $account, $remember);
    }

    /** @param  callable(): JsonResponse  $step */
    private function answer(callable $step, string $operation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($step): JsonResponse {
            try {
                return $this->google->isConfigured() ? $step() : throw new GoogleSignInRefused(GoogleSignInRefused::OFF);
            } catch (GoogleSignInRefused $refused) {
                [$status, $message] = self::REFUSALS[$refused->reason];

                return response()->json(['message' => $message, 'code' => $refused->reason], $status);
            }
        }, 'Unable to sign in with Google right now.', $operation);
    }

    /** This browser's own cookie, or an empty text, which no attempt has. */
    private static function browser(Request $request): string
    {
        $browser = $request->cookies->get(self::BROWSER_COOKIE);

        return is_string($browser) ? $browser : '';
    }

    /** Anything but text becomes an empty one, which no attempt has. */
    private static function text(Request $request, string $field): string
    {
        $value = $request->input($field);

        return is_string($value) ? $value : '';
    }
}
