<?php

namespace App\Services\Auth\Google;

use App\Support\Storefront;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use SensitiveParameter;

/** The only place that talks with Google about sign-in (ADR 0057). */
class GoogleClient
{
    private const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';

    private const TOKENS = 'https://oauth2.googleapis.com/token';

    private const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

    /** The customer waits on the return page meanwhile. */
    private const CONNECT_SECONDS = 3;

    private const ANSWER_SECONDS = 5;

    /** Google sign-in is on only with both keys. */
    public function isConfigured(): bool
    {
        return filled(config('services.google.client_id')) && filled(config('services.google.client_secret'));
    }

    /** Google's page where the customer picks an account. */
    public function signInUrl(string $state, string $nonce, #[SensitiveParameter] string $codeVerifier, string $language): string
    {
        return $this->address(self::AUTHORIZE).'?'.http_build_query([
            'client_id' => config('services.google.client_id'),
            'redirect_uri' => self::returnUrl(),
            'response_type' => 'code',
            'scope' => 'openid email profile',
            'state' => $state,
            'nonce' => $nonce,
            'code_challenge' => self::base64Url(hash('sha256', $codeVerifier, true)),
            'code_challenge_method' => 'S256',
            'prompt' => 'select_account',
            'hl' => $language,
        ], encoding_type: PHP_QUERY_RFC3986);
    }

    /**
     * Trades the one-time code for what Google knows about the person. It can take seconds, so nobody
     * may call it while a transaction is open: SQLite has one writer (ADR 0054).
     *
     * @throws GoogleSignInRefused
     */
    public function identity(#[SensitiveParameter] string $code, #[SensitiveParameter] string $codeVerifier, string $nonce): GoogleIdentity
    {
        try {
            $answer = Http::asForm()->acceptJson()->withoutRedirecting()
                ->connectTimeout(self::CONNECT_SECONDS)->timeout(self::ANSWER_SECONDS)
                ->post($this->address(self::TOKENS), [
                    'grant_type' => 'authorization_code',
                    'code' => $code,
                    'client_id' => config('services.google.client_id'),
                    'client_secret' => config('services.google.client_secret'),
                    'redirect_uri' => self::returnUrl(),
                    'code_verifier' => $codeVerifier,
                ]);
        } catch (ConnectionException) {
            throw $this->unavailable('no answer');
        }
        if ($answer->json('error') === 'invalid_grant') {
            throw new GoogleSignInRefused(GoogleSignInRefused::EXPIRED);
        }
        if (! $answer->successful()) {
            throw $this->unavailable('refused', $answer->status(), $answer->json('error'));
        }

        return $this->checked(self::claims($answer->json('id_token')), $nonce);
    }

    /**
     * The token comes straight from Google over TLS, in answer to our secret, so its signature adds
     * nothing: https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo
     *
     * @param  array<string, mixed>  $claims
     */
    private function checked(array $claims, string $nonce): GoogleIdentity
    {
        $problem = match (true) {
            ! in_array($claims['iss'] ?? null, self::ISSUERS, true) => 'iss',
            ($claims['aud'] ?? null) !== config('services.google.client_id') => 'aud',
            ! is_int($claims['exp'] ?? null) || $claims['exp'] <= now()->timestamp => 'exp',
            ($claims['nonce'] ?? null) !== $nonce => 'nonce',
            ! is_string($claims['sub'] ?? null) || $claims['sub'] === '' || strlen($claims['sub']) > 255 => 'sub',
            ! is_string($claims['email'] ?? null) || strlen($claims['email']) > 255
                || filter_var($claims['email'], FILTER_VALIDATE_EMAIL) === false => 'email',
            default => null,
        };
        if ($problem !== null) {
            throw $this->unavailable("ID token with a wrong {$problem}");
        }
        // Google's own example shows it as text.
        if (! in_array($claims['email_verified'] ?? null, [true, 'true'], true)) {
            throw new GoogleSignInRefused(GoogleSignInRefused::EMAIL_UNVERIFIED);
        }

        return GoogleIdentity::fromClaims($claims);
    }

    /** @return array<string, mixed> empty when it is no token */
    private static function claims(#[SensitiveParameter] mixed $idToken): array
    {
        $payload = is_string($idToken) ? explode('.', $idToken)[1] ?? '' : '';
        $claims = json_decode((string) base64_decode(strtr($payload, '-_', '+/'), true), true);

        return is_array($claims) ? $claims : [];
    }

    private static function returnUrl(): string
    {
        return Storefront::url('login/google');
    }

    /** Google's address, or the stand-in's with the same path: only in a test environment, and only on this machine. */
    private function address(string $google): string
    {
        $standIn = config('services.google.test_server');
        if (blank($standIn) || ! app()->environment(['testing', 'e2e'])) {
            return $google;
        }
        if (preg_match('~^http://127\.0\.0\.1:\d+$~D', $standIn) !== 1) {
            throw new RuntimeException('GOOGLE_TEST_SERVER must look like http://127.0.0.1:1234.');
        }

        return $standIn.parse_url($google, PHP_URL_PATH);
    }

    private function unavailable(string $problem, ?int $status = null, mixed $error = null): GoogleSignInRefused
    {
        Log::error('GoogleClient.identity: Google sign-in failed.', [
            'problem' => $problem, 'status' => $status, 'error' => is_string($error) ? mb_substr($error, 0, 60) : null,
        ]);

        return new GoogleSignInRefused(GoogleSignInRefused::UNAVAILABLE);
    }

    private static function base64Url(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }
}
