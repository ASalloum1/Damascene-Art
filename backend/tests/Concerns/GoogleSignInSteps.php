<?php

namespace Tests\Concerns;

use Illuminate\Http\Client\Request as OutgoingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/**
 * Sign-in with Google (ADR 0057) from a customer's browser, with Google replaced at the network.
 * The stand-in refuses what Google would refuse: a code used twice, or sent with another client,
 * return address or PKCE verifier than the ones the sign-in started with.
 */
trait GoogleSignInSteps
{
    private const GOOGLE_TOKENS = 'https://oauth2.googleapis.com/token';

    /** Google vouches for a Gmail address, such as the one of chooseGoogleAccount(), but not for this one. */
    private const YAHOO = ['sub' => '200', 'email' => 'rana@example.com'];

    /** @var array<string, array{request: array<string, string>, claims: array<string, mixed>}> by unused code */
    private array $googleCodes = [];

    private function setUpGoogle(): void
    {
        config([
            'services.google.client_id' => 'test-client',
            'services.google.client_secret' => 'test-google-secret',
            'app.storefront_url' => 'http://localhost',
        ]);
        Http::preventStrayRequests();
        Http::fake([self::GOOGLE_TOKENS => $this->exchangeCode(...)]);
        $this->bootstrapCustomerCsrf();
    }

    private function exchangeCode(OutgoingRequest $sent): mixed
    {
        $code = $this->googleCodes[$sent['code']] ?? null;
        unset($this->googleCodes[$sent['code']]);
        if ($sent['client_id'] !== 'test-client' || $sent['client_secret'] !== 'test-google-secret') {
            return Http::response(['error' => 'invalid_client'], 401);
        }
        $challenge = rtrim(strtr(base64_encode(hash('sha256', $sent['code_verifier'], true)), '+/', '-_'), '=');
        if (! $code || $sent['grant_type'] !== 'authorization_code'
            || $sent['redirect_uri'] !== $code['request']['redirect_uri'] || $challenge !== $code['request']['code_challenge']) {
            return Http::response(['error' => 'invalid_grant'], 400);
        }

        return Http::response(['access_token' => 'test-access-token', 'token_type' => 'Bearer', 'id_token' => self::idToken($code['claims'])]);
    }

    private static function idToken(array $claims): string
    {
        $encode = fn (string $part): string => rtrim(strtr(base64_encode($part), '+/', '-_'), '=');

        return $encode('{"alg":"RS256"}').'.'.$encode(json_encode($claims)).'.'.$encode('signature');
    }

    /** Presses the button. The answer's address is Google's page. */
    private function startGoogle(array $data = []): TestResponse
    {
        $response = $this->postJson('/api/customers/google/start', $data);
        foreach ($response->headers->getCookies() as $cookie) {
            $this->withUnencryptedCookie($cookie->getName(), (string) $cookie->getValue());
        }

        return $response;
    }

    /**
     * The customer picks an account at Google and comes back to the site.
     *
     * @param  array<string, mixed>  $claims  what Google says about the account, over a plain Gmail account
     * @return array{code: string, state: string} what Google adds to the return address
     */
    private function chooseGoogleAccount(TestResponse $started, array $claims = []): array
    {
        parse_str(parse_url($started->assertOk()->json('data.url'), PHP_URL_QUERY), $request);
        $code = '4/'.Str::random(40);
        $this->googleCodes[$code] = ['request' => $request, 'claims' => array_filter([
            'iss' => 'https://accounts.google.com',
            'aud' => $request['client_id'],
            'sub' => '100000000000000000001',
            'email' => 'huda_haddad@gmail.com',
            'email_verified' => true,
            'name' => 'Huda Haddad',
            'given_name' => 'Huda',
            'family_name' => 'Haddad',
            'nonce' => $request['nonce'],
            'iat' => now()->timestamp,
            'exp' => now()->addHour()->timestamp,
            ...$claims,
        ], fn (mixed $claim): bool => $claim !== null)];

        return ['code' => $code, 'state' => $request['state']];
    }

    /** @param  mixed  $password  of the account, once the site has asked for it */
    private function openWithGoogle(string $state, mixed $password = null): TestResponse
    {
        $response = $this->postJson('/api/customers/google/login', ['state' => $state, ...($password === null ? [] : ['password' => $password])]);
        if ($session = $response->getCookie('damascene_customer_session', false)) {
            $this->withUnencryptedCookie('damascene_customer_session', $session->getValue());
            $this->withHeader('X-XSRF-TOKEN', $response->getCookie('XSRF-CUSTOMER', false)->getValue());
        }

        return $response;
    }

    /** The whole way in, as far as the session. */
    private function signInWithGoogle(array $claims = [], array $data = []): TestResponse
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle($data), $claims);
        $this->postJson('/api/customers/google/verify', $answer)->assertOk();

        return $this->openWithGoogle($answer['state']);
    }

    /**
     * Google's answer is in, and the account wants its password.
     *
     * @param  bool  $named  whether the account has the address that Google named, so that the answer may name it
     * @return string the state to send the password with
     */
    private function askedForPassword(array $claims = self::YAHOO, array $data = [], bool $named = true): string
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle($data), $claims);
        $this->postJson('/api/customers/google/verify', $answer)->assertOk();
        $this->openWithGoogle($answer['state'])->assertConflict()->assertExactJson([
            'message' => 'Enter the password of this account once.', 'code' => 'password_needed', 'email' => $named ? $claims['email'] : null,
        ]);

        return $answer['state'];
    }

    private function assertWrongPassword(TestResponse $response): void
    {
        $response->assertUnauthorized()->assertExactJson(['message' => 'The password is incorrect.', 'code' => 'wrong_password']);
    }

    /**
     * Google as a server on this machine, for one request: a faked answer has no size, no speed and keeps nobody waiting.
     *
     * @param  string  $answer  PHP that answers on $connection
     * @return array{resource, array<int, resource>, string} the process, its pipes and its address for GOOGLE_TEST_SERVER
     */
    private function googleInAnotherProcess(string $answer): array
    {
        $process = proc_open([PHP_BINARY, '-r', <<<'PHP'
        $server = stream_socket_server('tcp://127.0.0.1:0');
        echo explode(':', stream_socket_get_name($server, false))[1], "\n";
        $connection = stream_socket_accept($server, 20);
        fread($connection, 8192);

        PHP.$answer], [['pipe', 'r'], ['pipe', 'w'], ['pipe', 'w']], $pipes);
        $this->assertIsResource($process);

        return [$process, $pipes, 'http://127.0.0.1:'.trim(fgets($pipes[1]))];
    }

    /** Runs the steps in a browser with its own cookies, then goes back to the first one. */
    private function fromAnotherBrowser(callable $steps): void
    {
        [$cookies, $token] = [$this->unencryptedCookies, $this->defaultHeaders['X-XSRF-TOKEN']];
        $this->unencryptedCookies = [];
        $this->bootstrapCustomerCsrf();
        $steps();
        $this->unencryptedCookies = $cookies;
        $this->withHeader('X-XSRF-TOKEN', $token);
    }

    private function assertExpired(TestResponse $response): void
    {
        $response->assertGone()->assertJsonPath('code', 'google_sign_in_expired');
    }
}
