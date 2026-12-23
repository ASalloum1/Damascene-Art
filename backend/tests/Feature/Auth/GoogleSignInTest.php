<?php

namespace Tests\Feature\Auth;

use App\Models\GoogleSignInAttempt;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request as OutgoingRequest;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CustomerAccountSteps;
use Tests\Concerns\GoogleSignInSteps;
use Tests\TestCase;

/** #390 (ADR 0057): «الدخول عبر Google» opens a customer's account, and makes one for a new customer. */
class GoogleSignInTest extends TestCase
{
    use CreatesPortalFixtures;
    use CustomerAccountSteps;
    use GoogleSignInSteps;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpGoogle();
    }

    public function test_a_new_customer_gets_an_open_account_from_what_google_says(): void
    {
        $this->signInWithGoogle()->assertOk()
            ->assertJsonPath('data.user.type', 'customers')
            ->assertJsonPath('data.user.first_name', 'Huda')
            ->assertJsonPath('data.user.last_name', 'Haddad')
            ->assertJsonPath('data.user.email', 'huda_haddad@gmail.com')
            ->assertJsonPath('data.user.phone', null)
            ->assertJsonPath('data.user.address', null);

        $this->getJson('/api/customers/me')->assertOk()->assertJsonPath('data.user.email', 'huda_haddad@gmail.com');
        $this->getJson('/api/customers/account')->assertOk();
        $this->assertCount(0, $this->sentEmails());
    }

    #[TestWith(['', ''])]
    #[TestWith(['test-client', ''])]
    #[TestWith(['', 'test-google-secret'])]
    public function test_without_both_keys_the_button_is_off_and_every_step_is_refused(string $id, string $secret): void
    {
        $this->getJson('/api/customers/sign-in-options')->assertOk()->assertExactJson(['data' => ['google' => true]]);
        config(['services.google.client_id' => $id, 'services.google.client_secret' => $secret]);

        $this->getJson('/api/customers/sign-in-options')->assertOk()->assertExactJson(['data' => ['google' => false]]);
        foreach (['start', 'verify', 'login'] as $step) {
            $this->postJson('/api/customers/google/'.$step, ['state' => 'state', 'code' => 'code'])
                ->assertNotFound()->assertJsonPath('code', 'google_sign_in_off');
        }
        Http::assertNothingSent();
        $this->account('huda@example.com');
        $this->signIn('huda@example.com')->assertOk();
    }

    public function test_the_button_leads_to_googles_page_and_asks_only_for_the_name_email_and_picture(): void
    {
        $url = $this->withHeader('Accept-Language', 'en')->startGoogle()->assertOk()->json('data.url');

        $this->assertStringStartsWith('https://accounts.google.com/o/oauth2/v2/auth?', $url);
        parse_str(parse_url($url, PHP_URL_QUERY), $request);
        $this->assertSame('openid email profile', $request['scope']);
        $this->assertSame('select_account', $request['prompt']);
        $this->assertSame('http://localhost/login/google', $request['redirect_uri']);
        $this->assertSame('en', $request['hl']);
        $this->assertStringNotContainsString('test-google-secret', $url);
    }

    /** The rule of the same browser rests on it: no script reads it, and no other site's form brings it along. */
    public function test_the_cookie_that_marks_the_browser_stays_with_the_google_requests(): void
    {
        $cookie = $this->startGoogle()->assertOk()->getCookie('damascene_google_browser', false);

        $this->assertTrue($cookie->isHttpOnly());
        $this->assertSame('/api/customers/google', $cookie->getPath());
        $this->assertSame('lax', $cookie->getSameSite());
    }

    /** Each start writes a row, and each verify can keep a PHP process waiting for Google. */
    #[TestWith(['start', 200])]
    #[TestWith(['verify', 410])]
    public function test_the_steps_before_the_account_opens_have_the_limit_of_sign_in(string $step, int $status): void
    {
        config(['auth.portal_login_per_minute' => 2]);

        foreach ([$status, $status, 429] as $expected) {
            $this->postJson('/api/customers/google/'.$step, ['state' => 'state', 'code' => 'code'])->assertStatus($expected);
        }
    }

    public function test_the_database_holds_neither_the_identity_nor_the_verifier_in_clear(): void
    {
        $this->postJson('/api/customers/google/verify', $this->chooseGoogleAccount($this->startGoogle()))->assertOk();

        $row = json_encode(DB::table('google_sign_in_attempts')->sole());
        $this->assertStringNotContainsString('huda_haddad', $row);
        $this->assertStringNotContainsString(GoogleSignInAttempt::query()->sole()->code_verifier, $row);
    }

    /** Google sends the customer to the site's own address, where this browser's cookie would be missing. */
    public function test_a_site_opened_from_another_address_is_told_the_right_one_before_google(): void
    {
        config(['app.storefront_url' => 'http://localhost:5173']);

        $this->startGoogle()->assertConflict()
            ->assertJsonPath('code', 'wrong_address')->assertJsonPath('url', 'http://localhost:5173/login');
        $this->assertDatabaseCount('google_sign_in_attempts', 0);

        $this->withHeader('Origin', 'http://localhost:5173');
        $this->startGoogle()->assertOk();
    }

    public function test_the_return_works_once(): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle());
        $this->postJson('/api/customers/google/verify', $answer)->assertOk();
        $this->assertExpired($this->postJson('/api/customers/google/verify', $answer));
        Http::assertSentCount(1);

        $this->openWithGoogle($answer['state'])->assertOk();
        $this->postJson('/api/customers/logout')->assertNoContent();
        $this->bootstrapCustomerCsrf();
        $this->assertExpired($this->openWithGoogle($answer['state']));
    }

    public function test_the_return_works_only_in_the_browser_that_pressed_the_button(): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle());
        $this->fromAnotherBrowser(fn () => $this->assertExpired($this->postJson('/api/customers/google/verify', $answer)));
        $this->fromAnotherBrowser(function () use ($answer): void {
            $this->startGoogle()->assertOk();
            $this->assertExpired($this->postJson('/api/customers/google/verify', $answer));
        });
        Http::assertNothingSent();

        $this->postJson('/api/customers/google/verify', $answer)->assertOk();
        $this->fromAnotherBrowser(fn () => $this->assertExpired($this->openWithGoogle($answer['state'])));
        $this->openWithGoogle($answer['state'])->assertOk();
    }

    public function test_the_return_works_only_for_a_short_time(): void
    {
        $this->freezeTime();
        [$first, $second, $late] = array_map(fn (): array => $this->chooseGoogleAccount($this->startGoogle()), range(1, 3));
        $this->travel(GoogleSignInAttempt::MINUTES_AT_GOOGLE * 60 - 1)->seconds();
        $this->postJson('/api/customers/google/verify', $first)->assertOk();
        $this->postJson('/api/customers/google/verify', $second)->assertOk();
        $this->travel(1)->seconds();
        $this->assertExpired($this->postJson('/api/customers/google/verify', $late));

        $this->travel(GoogleSignInAttempt::MINUTES_TO_OPEN * 60 - 2)->seconds();
        $this->openWithGoogle($first['state'])->assertOk();
        $this->travel(1)->seconds();
        $this->assertExpired($this->openWithGoogle($second['state']));

        $this->startGoogle()->assertOk();
        $this->assertDatabaseCount('google_sign_in_attempts', 1);
    }

    public function test_an_answer_that_was_not_verified_opens_nothing(): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle());

        $this->assertExpired($this->openWithGoogle($answer['state']));
        $this->assertExpired($this->postJson('/api/customers/google/verify', ['state' => ['x'], 'code' => $answer['code']]));
        $this->assertExpired($this->postJson('/api/customers/google/verify', ['state' => $answer['state']]));
        $this->assertDatabaseCount('users', 0);
    }

    /** Two tabs, or a second press after the back button. */
    public function test_a_second_press_leaves_the_first_one_working(): void
    {
        $first = $this->chooseGoogleAccount($this->startGoogle());
        $this->startGoogle()->assertOk();

        $this->postJson('/api/customers/google/verify', $first)->assertOk();
        $this->openWithGoogle($first['state'])->assertOk();
    }

    /** The return page is a fresh page, whose first request can meet an old token and is sent again. */
    public function test_a_request_refused_for_its_csrf_token_does_not_use_up_the_answer(): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle());
        $token = $this->defaultHeaders['X-XSRF-TOKEN'];
        $this->withHeader('X-XSRF-TOKEN', 'old')->postJson('/api/customers/google/verify', $answer)->assertStatus(419);

        $this->withHeader('X-XSRF-TOKEN', $token)->postJson('/api/customers/google/verify', $answer)->assertOk();
    }

    public function test_an_email_that_google_has_not_verified_is_refused(): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle(), ['email_verified' => false]);

        $this->postJson('/api/customers/google/verify', $answer)->assertForbidden()->assertJsonPath('code', 'google_email_unverified');
        $this->assertExpired($this->openWithGoogle($answer['state']));
        $this->assertDatabaseCount('users', 0);
    }

    /** As in the example of Google's documentation (GoogleClient::checked()). */
    public function test_a_verified_email_written_as_text_counts(): void
    {
        $this->signInWithGoogle(['email_verified' => 'true'])->assertOk();
    }

    public static function untrustedTokens(): array
    {
        return [
            'another issuer' => [['iss' => 'https://accounts.example.com']],
            'for another site' => [['aud' => 'another-client']],
            'expired' => [['exp' => 1_700_000_000]],
            'for another sign-in' => [['nonce' => 'another-nonce']],
            'no account number' => [['sub' => null]],
            'an empty account number' => [['sub' => '']],
            'an account number that no column holds' => [['sub' => str_repeat('1', 256)]],
            'no email' => [['email' => null]],
            'an email that is none' => [['email' => 'huda haddad@example.com']],
        ];
    }

    #[DataProvider('untrustedTokens')]
    public function test_a_token_that_is_not_for_this_sign_in_is_refused(array $claims): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle(), $claims);

        $this->postJson('/api/customers/google/verify', $answer)->assertServiceUnavailable()->assertJsonPath('code', 'google_unavailable');
        $this->assertExpired($this->openWithGoogle($answer['state']));
        $this->assertDatabaseCount('users', 0);
    }

    #[TestWith(['timeout'])]
    #[TestWith(['down'])]
    #[TestWith(['nonsense'])]
    #[TestWith(['refused client'])]
    public function test_when_google_does_not_answer_the_customer_is_told_so(string $trouble): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle());
        if ($trouble === 'refused client') {
            config(['services.google.client_secret' => 'an-old-secret']);
        } else {
            Http::swap(new Factory);
            Http::preventStrayRequests();
            Http::fake([self::GOOGLE_TOKENS => match ($trouble) {
                'timeout' => fn () => throw new ConnectionException('cURL error 28'),
                'down' => Http::response('Bad Gateway', 502),
                'nonsense' => Http::response('<html>', 200),
            }]);
        }

        $this->postJson('/api/customers/google/verify', $answer)->assertServiceUnavailable()->assertJsonPath('code', 'google_unavailable');
        $this->assertExpired($this->openWithGoogle($answer['state']));
    }

    /** Our secret would go along. */
    public function test_the_question_to_google_follows_no_redirect(): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle());
        Http::swap(new Factory);
        Http::fake([
            self::GOOGLE_TOKENS => Http::response(status: 307, headers: ['Location' => 'https://example.com/token']),
            'example.com/*' => $this->exchangeCode(...),
        ]);

        $this->postJson('/api/customers/google/verify', $answer)->assertServiceUnavailable();
        Http::assertSentCount(1);
    }

    public function test_a_code_that_google_no_longer_takes_is_an_old_sign_in(): void
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle());

        $this->assertExpired($this->postJson('/api/customers/google/verify', [...$answer, 'code' => 'another-code']));
    }

    public function test_the_same_google_account_opens_the_same_account_after_its_email_changed_here(): void
    {
        $id = $this->signInWithGoogle()->json('data.user.id');
        User::query()->whereKey($id)->update(['email' => 'huda@example.com']);

        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()
            ->assertJsonPath('data.user.id', $id)->assertJsonPath('data.user.email', 'huda@example.com'));
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle(['email' => 'moved_away@gmail.com'])->assertOk()
            ->assertJsonPath('data.user.id', $id));
        $this->assertDatabaseCount('users', 1);
    }

    /** A Google account of an organisation: Google hosts its email too, and says so with `hd`. */
    public function test_an_organisations_google_account_gets_an_account_as_well(): void
    {
        $this->signInWithGoogle(['email' => 'Rana@Example.com', 'hd' => 'example.com'])->assertOk()
            ->assertJsonPath('data.user.email', 'rana@example.com');
    }

    public function test_staff_are_sent_to_their_own_sign_in_page(): void
    {
        $this->account('huda_haddad@gmail.com', ['type' => 'admin']);

        $this->signInWithGoogle()->assertForbidden()
            ->assertJsonPath('code', 'wrong_portal')->assertJsonPath('login_url', '/staff/login');
        $this->getJson('/api/customers/me')->assertUnauthorized();
    }

    public function test_a_disabled_account_stays_closed(): void
    {
        $this->account('huda_haddad@gmail.com', ['status' => 'disabled']);
        $this->signInWithGoogle()->assertForbidden()->assertJsonPath('code', 'account_disabled');

        $id = $this->signInWithGoogle(['sub' => '200', 'email' => 'rana_ali@gmail.com'])->assertOk()->json('data.user.id');
        User::query()->whereKey($id)->update(['status' => 'disabled']);
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle(['sub' => '200', 'email' => 'rana_ali@gmail.com'])
            ->assertForbidden()->assertJsonPath('code', 'account_disabled'));
    }

    public function test_a_browser_that_is_signed_in_already_keeps_its_account(): void
    {
        $id = $this->signInWithGoogle()->json('data.user.id');
        $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.id', $id);

        $this->signInWithGoogle(['sub' => '200', 'email' => 'rana_ali@gmail.com'])
            ->assertConflict()->assertJsonPath('code', 'already_authenticated');
        $this->getJson('/api/customers/me')->assertOk()->assertJsonPath('data.user.id', $id);
        $this->assertDatabaseCount('users', 1);
    }

    #[TestWith([['given_name' => 'Huda', 'family_name' => null], 'Huda', ''])]
    #[TestWith([['given_name' => null, 'family_name' => null], 'Huda Haddad', ''])]
    #[TestWith([['given_name' => null, 'family_name' => null, 'name' => null], 'huda_haddad', ''])]
    // The forms of the site refuse a NUL byte, and a line break or a mark that turns the text around has no place in a name.
    #[TestWith([['given_name' => "Hu\0da\r\nNour", 'family_name' => "\u{202E}Haddad\n"], 'Hu da Nour', 'Haddad'])]
    public function test_a_name_that_google_does_not_give_stays_empty_or_comes_from_what_it_gives(array $claims, string $first, string $last): void
    {
        $this->signInWithGoogle($claims)->assertOk()
            ->assertJsonPath('data.user.first_name', $first)->assertJsonPath('data.user.last_name', $last);
    }

    #[TestWith([true])]
    #[TestWith([false])]
    public function test_remember_me_lasts_as_long_as_with_a_password(bool $remember): void
    {
        $withGoogle = $this->signInWithGoogle(data: ['remember' => $remember])->assertOk();
        $this->account('rana@example.com');
        $withPassword = null;
        $this->fromAnotherBrowser(function () use (&$withPassword, $remember): void {
            $withPassword = $this->postJson('/api/customers/login', ['email' => 'rana@example.com', 'password' => 'password123', 'remember' => $remember])->assertOk();
        });

        $expiry = fn (TestResponse $response): int => $response->getCookie('damascene_customer_session', false)->getExpiresTime();
        $this->assertEqualsWithDelta($expiry($withPassword), $expiry($withGoogle), 5);
        $this->assertSame($remember, $expiry($withGoogle) > 0);
        [$google, $password] = DB::table('sessions')->whereNotNull('user_id')->orderBy('user_id')->get()->all();
        $this->assertEquals($password->remembered, $google->remembered);
        $this->assertEqualsWithDelta(strtotime($password->expires_at), strtotime($google->expires_at), 5);
    }

    /** The answer and its time must not tell which addresses use Google. */
    public function test_a_password_never_opens_an_account_that_has_none(): void
    {
        $this->signInWithGoogle();
        $this->account('rana@example.com');

        foreach (['huda_haddad@gmail.com', 'rana@example.com', 'nobody@example.com'] as $email) {
            $this->fromAnotherBrowser(function () use ($email): void {
                $hashes = $this->passwordHashesDuring(fn () => $this->signIn($email, 'not-the-password')
                    ->assertUnauthorized()->assertExactJson(['message' => 'Invalid credentials.']));
                $this->assertSame(1, $hashes, $email);
            });
        }
    }

    public function test_forgot_password_gives_an_account_without_one_its_first_password(): void
    {
        $id = $this->signInWithGoogle()->json('data.user.id');
        $this->fromAnotherBrowser(function () use ($id): void {
            $this->postJson('/api/customers/password-reset-link', ['email' => 'huda_haddad@gmail.com'])->assertAccepted();
            $token = $this->linkSentTo('huda_haddad@gmail.com', 'reset-password');
            $this->postJson('/api/customers/password-reset', [
                'token' => $token, 'password' => 'first-password-1', 'password_confirmation' => 'first-password-1',
            ])->assertOk();

            $this->signIn('huda_haddad@gmail.com', 'first-password-1')->assertOk()->assertJsonPath('data.user.id', $id);
        });
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.id', $id));
    }

    public function test_an_account_without_a_password_cannot_be_given_one_by_guessing_the_old_one(): void
    {
        $this->signInWithGoogle()->assertOk();

        $this->putJson('/api/customers/profile/password', [
            'current_password' => 'anything', 'password' => 'new-password-1', 'password_confirmation' => 'new-password-1',
        ])->assertUnprocessable();
    }

    /** Google gives no phone and no address, and sometimes no last name. The customer types them at checkout. */
    public function test_a_new_customer_places_an_order_after_typing_what_google_does_not_give(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Mosaic box', amount: 0);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => Store::query()->where('system_key', 'online-store')->firstOrFail()->id,
            'quantity' => 3,
        ]);
        $this->signInWithGoogle(['family_name' => null])->assertOk();
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])->assertCreated();
        $order = [
            'first_name' => 'Huda', 'last_name' => 'Haddad', 'phone' => '0999000390', 'country' => 'SY',
            'street' => 'Bab Touma Street', 'city' => 'Damascus', 'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $this->getJson('/api/customers/cart-summary')->json('data.price_review_token'),
        ];
        $this->postJson('/api/customers/checkout', [...$order, 'last_name' => '', 'phone' => ''])
            ->assertUnprocessable()->assertJsonValidationErrors(['last_name', 'phone']);

        $this->postJson('/api/customers/checkout', $order)->assertCreated();
        $this->getJson('/api/customers/me')->assertOk()
            ->assertJsonPath('data.user.last_name', 'Haddad')->assertJsonPath('data.user.phone', '0999000390');
        $this->assertCount(1, $this->emailsTo('huda_haddad@gmail.com'));
    }

    public function test_no_code_secret_or_email_reaches_the_log(): void
    {
        $lines = [];
        Log::listen(function (MessageLogged $line) use (&$lines): void {
            $lines[] = $line->message.json_encode($line->context, JSON_UNESCAPED_SLASHES);
        });
        $refused = $this->chooseGoogleAccount($this->startGoogle(), ['aud' => 'another-client']);
        $this->postJson('/api/customers/google/verify', $refused)->assertServiceUnavailable();
        $unsent = $this->chooseGoogleAccount($this->startGoogle());
        Http::swap(new Factory);
        Http::fake([self::GOOGLE_TOKENS => fn () => throw new RuntimeException('sent '.$unsent['code'])]);
        $this->postJson('/api/customers/google/verify', $unsent)->assertInternalServerError();

        $log = implode("\n", $lines);
        $this->assertCount(2, $lines);
        foreach ([$refused['code'], $refused['state'], $unsent['code'], $unsent['state'], 'test-google-secret', 'huda_haddad'] as $private) {
            $this->assertStringNotContainsString($private, $log);
        }
    }

    public function test_a_long_error_from_google_does_not_fill_the_log(): void
    {
        $logged = null;
        Log::listen(function (MessageLogged $line) use (&$logged): void {
            $logged = $line->context['error'];
        });
        $answer = $this->chooseGoogleAccount($this->startGoogle());
        Http::swap(new Factory);
        Http::fake([self::GOOGLE_TOKENS => Http::response(['error' => str_repeat('x', 5000)], 400)]);

        $this->postJson('/api/customers/google/verify', $answer)->assertServiceUnavailable();
        $this->assertSame(60, strlen($logged));
    }

    /** Wherever a user is part of an answer: that somebody uses Google is their own business. */
    public function test_a_user_in_an_answer_says_nothing_about_google(): void
    {
        $this->signInWithGoogle(['picture' => 'https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c'])->assertOk();

        $this->assertStringNotContainsString('google', User::query()->sole()->toJson());
    }

    /** No setting of a real site can send a customer's code, and our secret with it, anywhere but to Google. */
    #[TestWith(['production'])]
    #[TestWith(['local'])]
    #[TestWith(['staging'])]
    public function test_a_real_site_talks_only_with_google(string $environment): void
    {
        config(['services.google.test_server' => 'http://127.0.0.1:9']);
        $this->app['env'] = $environment;

        $answer = $this->chooseGoogleAccount($started = $this->startGoogle());
        $this->assertStringStartsWith('https://accounts.google.com/', $started->json('data.url'));
        $this->postJson('/api/customers/google/verify', $answer)->assertOk();
        Http::assertSentCount(1);
        Http::assertSent(fn (OutgoingRequest $sent): bool => $sent->url() === self::GOOGLE_TOKENS);
    }

    public function test_the_end_to_end_tests_replace_google_only_on_this_machine(): void
    {
        $this->app['env'] = 'e2e';
        config(['services.google.test_server' => 'http://127.0.0.1:4390']);
        $this->assertStringStartsWith('http://127.0.0.1:4390/o/oauth2/v2/auth?', $this->startGoogle()->assertOk()->json('data.url'));

        foreach (['https://google.example.com', 'http://127.0.0.1.example.com:80', "http://127.0.0.1:4390\n.example.com"] as $elsewhere) {
            config(['services.google.test_server' => $elsewhere]);
            $this->startGoogle()->assertInternalServerError();
        }
    }
}
