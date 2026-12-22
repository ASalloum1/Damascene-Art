<?php

namespace Tests\Feature\Auth;

use App\Mail\PasswordResetMail;
use App\Models\User;
use App\Services\Auth\PasswordResetLink;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CustomerAccountSteps;
use Tests\TestCase;

/**
 * A customer who forgot the password chooses a new one through a link sent to their email (#384,
 * ADR 0055). The emails are read from the in-memory mailer, after the queue ran them.
 */
class CustomerPasswordResetTest extends TestCase
{
    use CustomerAccountSteps;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->bootstrapCustomerCsrf();
    }

    public function test_a_customer_who_forgot_the_password_signs_in_with_a_new_one_from_the_emailed_link(): void
    {
        $this->account('huda@example.com');

        $this->requestLink('huda@example.com')->assertStatus(202)
            ->assertExactJson(['message' => 'Check your email to continue.']);
        $this->reset($this->linkSentTo('huda@example.com'), 'new-password')->assertOk()
            ->assertExactJson(['message' => 'Password updated successfully.']);

        $this->getJson('/api/customers/me')->assertUnauthorized();
        $this->signIn('huda@example.com')->assertUnauthorized();
        $this->signIn('huda@example.com', 'new-password')->assertOk();
    }

    #[DataProvider('accounts')]
    public function test_asking_for_a_link_answers_the_same_for_every_address(array $account, bool $getsLink): void
    {
        $unknown = $this->requestLink('unknown@example.com')->assertStatus(202)
            ->assertExactJson(['message' => 'Check your email to continue.']);
        $before = $this->account('known@example.com', $account)->fresh()->getAttributes();

        // Typed with other letter case and spaces, as sign-in accepts it.
        $known = $this->requestLink(' Known@Example.com ');

        $this->assertSame($unknown->getStatusCode(), $known->getStatusCode());
        $this->assertSame($unknown->getContent(), $known->getContent());
        $this->assertSame(array_keys($unknown->headers->all()), array_keys($known->headers->all()));
        $this->assertCount(0, $this->emailsTo('unknown@example.com'));
        $this->assertSame(
            $getsLink ? ['اختر كلمة مرور جديدة لحسابك في الفن الدمشقي'] : [],
            $this->emailsTo('known@example.com')->map->getSubject()->all(),
        );
        // Asking changes nothing in the account, and stores no address that has none.
        $this->assertSame($before, User::query()->sole()->getAttributes());
        $this->assertSame($getsLink ? ['known@example.com'] : [], DB::table('password_reset_tokens')->pluck('email')->all());
    }

    /** @return iterable<string, array{0: array<string, mixed>, 1: bool}> */
    public static function accounts(): iterable
    {
        yield 'activated customer' => [[], true];
        yield 'customer not activated yet' => [['activated_at' => null], true];
        yield 'disabled customer' => [['status' => 'disabled'], false];
        yield 'disabled customer not activated yet' => [['status' => 'disabled', 'activated_at' => null], false];
        yield 'staff' => [['type' => 'admin'], false];
    }

    /**
     * The password hash is nearly all of a request's time, so each address costs exactly one. On SQLite
     * the first write also locks every other request's writes until the end, so it comes at the same point.
     */
    #[DataProvider('accounts')]
    public function test_asking_for_a_link_takes_the_same_work_for_every_address(array $account, bool $getsLink): void
    {
        $this->account('known@example.com', $account);
        Mail::fake();
        $work = [];
        $this->countPasswordHashes(function () use (&$work): void {
            $work[] = 'hash';
        });
        DB::listen(function (QueryExecuted $query) use (&$work): void {
            if (! str_starts_with($query->sql, 'select')) {
                $work[] = strtok($query->sql, ' ');
            }
        });

        foreach (['unknown@example.com', 'known@example.com'] as $sent => $address) {
            $work = [];
            $this->requestLink($address)->assertStatus(202);
            $this->assertSame(['delete', 'hash', 'insert'], array_slice($work, 0, 3), $address);
            $this->assertSame(1, array_count_values($work)['hash'], $address);
            Mail::assertQueuedCount($sent + 1);
        }
    }

    public function test_past_the_limit_for_one_address_the_answer_stays_and_the_link_already_sent_works(): void
    {
        config(['auth.account_emails_per_address' => 2]);
        $this->account('huda@example.com');
        $general = $this->requestLink('huda@example.com');
        $this->requestLink('huda@example.com');

        $this->requestLink('huda@example.com');
        $limited = $this->requestLink('Huda@example.com');

        $this->assertSame($general->getStatusCode(), $limited->getStatusCode());
        $this->assertSame($general->getContent(), $limited->getContent());
        $this->assertCount(2, $this->emailsTo('huda@example.com'));
        $this->reset($this->linkSentTo('huda@example.com'))->assertOk();
        // Another kind of email has its own count.
        $this->postJson('/api/customers/activation-link', ['email' => 'huda@example.com'])->assertStatus(202);
        $this->assertCount(3, $this->emailsTo('huda@example.com'));
    }

    public function test_one_device_can_ask_only_so_often(): void
    {
        config(['auth.account_email_requests_per_minute' => 2]);

        $this->requestLink('one@example.com')->assertStatus(202);
        $this->requestLink('two@example.com')->assertStatus(202);
        $this->requestLink('three@example.com')->assertStatus(429)->assertHeader('Retry-After')
            ->assertExactJson(['error_code' => 'rate_limited', 'message' => 'Too many requests for an email. Try again later.']);
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.2']);
        $this->requestLink('three@example.com')->assertStatus(202);
    }

    public function test_one_device_can_try_links_only_so_often(): void
    {
        config(['auth.account_link_requests_per_minute' => 2]);

        $this->check('unknown')->assertStatus(410);
        $this->reset('unknown')->assertStatus(410);
        $this->reset('unknown')->assertStatus(429)->assertJsonPath('error_code', 'rate_limited');
    }

    /** Otherwise another site could send these from a visitor's browser. */
    #[DataProvider('requestsOfThePages')]
    public function test_a_request_without_the_csrf_token_is_refused(string $path): void
    {
        $user = $this->account('huda@example.com');
        $token = (new PasswordResetLink($user->id, Password::createToken($user)))->sealed();
        $data = ['email' => 'huda@example.com', 'token' => $token, 'password' => 'new-password', 'password_confirmation' => 'new-password'];
        $csrf = $this->defaultHeaders['X-XSRF-TOKEN'];

        $this->withoutHeader('X-XSRF-TOKEN')->postJson($path, $data)->assertStatus(419)->assertJsonPath('code', 'csrf_mismatch');

        $this->assertCount(0, $this->emailsTo('huda@example.com'));
        $this->assertTrue(Hash::check('password123', $user->fresh()->password));
        $this->withHeader('X-XSRF-TOKEN', $csrf)->postJson($path, $data)->assertSuccessful();
    }

    /** @return iterable<string, array{0: string}> */
    public static function requestsOfThePages(): iterable
    {
        yield 'ask for a link' => ['/api/customers/password-reset-link'];
        yield 'check a link' => ['/api/customers/password-reset/check'];
        yield 'save the new password' => ['/api/customers/password-reset'];
    }

    public function test_a_malformed_address_is_refused(): void
    {
        foreach (['not-an-email', '', "a\0b@example.com"] as $address) {
            $this->requestLink($address)->assertStatus(422)
                ->assertJsonPath('message', 'Validation failed.')->assertJsonStructure(['errors' => ['email']]);
        }
    }

    #[DataProvider('refusedPasswords')]
    public function test_a_refused_password_answers_like_sign_up_and_leaves_the_link_usable(string $password, string $confirmation, string $code): void
    {
        $this->account('huda@example.com');
        $this->requestLink('huda@example.com');
        $token = $this->linkSentTo('huda@example.com');

        $refused = $this->reset($token, $password, $confirmation)->assertStatus(422)->assertJsonPath('error_codes', ['password' => $code]);
        $signUp = $this->signUp('rana@example.com', ['password' => $password, 'password_confirmation' => $confirmation])->assertStatus(422);

        $this->assertSame($signUp->json(), $refused->json());
        $this->reset($token, 'new-password')->assertOk();
    }

    /** @return iterable<string, array{0: string, 1: string, 2: string}> */
    public static function refusedPasswords(): iterable
    {
        yield 'missing' => ['', '', 'required'];
        yield 'too short' => ['seven77', 'seven77', 'too_short'];
        yield 'not repeated' => ['new-password', 'other-password', 'mismatch'];
        // PHP refuses to hash it.
        yield 'with a NUL byte' => ["new\0password", "new\0password", 'invalid'];
    }

    public function test_a_link_works_for_one_hour(): void
    {
        $this->account('huda@example.com');
        $this->requestLink('huda@example.com');
        $first = $this->linkSentTo('huda@example.com');
        $this->travel(61)->minutes();
        $this->bootstrapCustomerCsrf();
        $this->assertRefused($first);
        $this->signIn('huda@example.com')->assertOk();

        $this->bootstrapCustomerCsrf();
        $this->requestLink('huda@example.com');
        $this->travel(59)->minutes();
        $this->bootstrapCustomerCsrf();
        $this->reset($this->linkSentTo('huda@example.com'))->assertOk();
    }

    public function test_a_link_works_once_and_a_new_one_replaces_the_old_one(): void
    {
        $this->account('huda@example.com');
        $this->requestLink('huda@example.com');
        $old = $this->linkSentTo('huda@example.com');
        // At once: no waiting time drops the second request in silence.
        $this->requestLink('huda@example.com');
        $new = $this->linkSentTo('huda@example.com');

        $this->assertRefused($old);
        $this->reset($new, 'new-password')->assertOk();
        $this->assertRefused($new);
        $this->signIn('huda@example.com', 'new-password')->assertOk();
    }

    public function test_checking_a_link_tells_whether_it_works_and_does_not_use_it_up(): void
    {
        $this->account('huda@example.com');
        $this->requestLink('huda@example.com');
        $token = $this->linkSentTo('huda@example.com');

        $this->get('/api/customers/password-reset?token='.$token)->assertStatus(405);
        $this->check($token)->assertNoContent();
        $this->check($token)->assertNoContent();
        $this->signIn('huda@example.com', 'new-password')->assertUnauthorized();
        $this->reset($token, 'new-password')->assertOk();

        $this->check($token)->assertStatus(410)
            ->assertExactJson(['message' => 'This link does not work any more.', 'code' => 'link_invalid']);
    }

    #[DataProvider('unknownLinks')]
    public function test_a_link_that_was_never_sent_is_refused(mixed $token): void
    {
        $this->account('huda@example.com');
        $this->requestLink('huda@example.com');

        $this->postJson('/api/customers/password-reset', ['token' => $token, 'password' => 'new-password', 'password_confirmation' => 'new-password'])
            ->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->check($token)->assertStatus(410);
        $this->signIn('huda@example.com')->assertOk();
    }

    /** @return iterable<string, array{0: mixed}> */
    public static function unknownLinks(): iterable
    {
        yield 'unknown' => [str_repeat('a', 300)];
        yield 'missing' => [null];
        yield 'not text' => [['a']];
        yield 'not a link' => ['1|token'];
    }

    public function test_a_new_password_ends_every_open_session_and_token_of_the_account(): void
    {
        $user = $this->account('huda@example.com');
        $other = $this->account('rana@example.com');
        $user->createToken('device');
        $other->createToken('device');
        $this->signInPortal($other);
        $this->signInPortal($user)->getJson('/api/customers/me')->assertOk();
        $signedIn = $this->unencryptedCookies;

        // The customer asks on another device.
        $this->unencryptedCookies = [];
        $this->bootstrapCustomerCsrf();
        $this->requestLink('huda@example.com');
        $this->reset($this->linkSentTo('huda@example.com'))->assertOk();

        $this->unencryptedCookies = $signedIn;
        $this->getJson('/api/customers/me')->assertUnauthorized();
        $this->assertSame([$other->id], DB::table('sessions')->whereNotNull('user_id')->pluck('user_id')->all());
        $this->assertSame([$other->id], DB::table('personal_access_tokens')->pluck('tokenable_id')->all());
    }

    public function test_a_new_password_also_activates_an_account_that_was_waiting(): void
    {
        $this->signUp('huda@example.com');
        $this->requestLink('huda@example.com');
        $this->signIn('huda@example.com')->assertForbidden()->assertJsonPath('code', 'not_activated');

        $this->reset($this->linkSentTo('huda@example.com'), 'new-password')->assertOk();

        $this->signIn('huda@example.com', 'new-password')->assertOk();
    }

    /** A stranger can use up both counts of an address and void its last link (ADR 0055). */
    public function test_a_waiting_customer_whose_other_emails_are_used_up_still_gets_in_through_a_new_password(): void
    {
        config(['auth.account_emails_per_address' => 2, 'auth.account_email_requests_per_minute' => 100]);
        for ($attempt = 1; $attempt <= 3; $attempt++) {
            $this->signUp('huda@example.com', ['password' => 'stranger-password']);
            $this->postJson('/api/customers/activation-link', ['email' => 'huda@example.com'])->assertStatus(202);
        }
        $this->assertCount(4, $this->emailsTo('huda@example.com'));

        $this->requestLink('huda@example.com')->assertStatus(202);
        $this->assertCount(5, $this->emailsTo('huda@example.com'));
        $this->reset($this->linkSentTo('huda@example.com'), 'new-password')->assertOk();

        $this->signIn('huda@example.com', 'stranger-password')->assertUnauthorized();
        $this->signIn('huda@example.com', 'new-password')->assertOk();
    }

    public function test_the_time_of_activation_stays_when_an_active_customer_changes_the_password(): void
    {
        $user = $this->account('huda@example.com', ['activated_at' => '2026-01-02 03:04:05']);
        $this->requestLink('huda@example.com');

        $this->reset($this->linkSentTo('huda@example.com'))->assertOk();

        $this->assertSame('2026-01-02 03:04:05', $user->fresh()->activated_at->toDateTimeString());
    }

    /** @param  array<string, string>  $change */
    #[DataProvider('laterChanges')]
    public function test_a_link_stops_working_when_the_account_is_no_longer_the_one_it_was_sent_for(array $change): void
    {
        $user = $this->account('huda@example.com');
        $this->requestLink('huda@example.com');
        $token = $this->linkSentTo('huda@example.com');
        $user->forceFill($change)->save();
        // The old address can belong to someone else meanwhile.
        $other = $this->account($user->email === 'huda@example.com' ? 'rana@example.com' : 'huda@example.com');

        $this->assertRefused($token);
        $this->assertTrue(Hash::check('password123', $user->fresh()->password));
        $this->assertTrue(Hash::check('password123', $other->fresh()->password));
    }

    /** @return iterable<string, array{0: array<string, string>}> */
    public static function laterChanges(): iterable
    {
        yield 'disabled' => [['status' => 'disabled']];
        yield 'made staff' => [['type' => 'admin']];
        yield 'another email address' => [['email' => 'other@example.com']];
    }

    /** @param  array<string, string>  $account */
    #[DataProvider('accountsWithoutALink')]
    public function test_staff_and_disabled_accounts_cannot_be_reset_with_a_link_made_another_way(array $account): void
    {
        $user = $this->account('manager@example.com', $account);

        $this->assertRefused((new PasswordResetLink($user->id, Password::createToken($user)))->sealed());
        $this->assertTrue(Hash::check('password123', $user->fresh()->password));
    }

    /** @return iterable<string, array{0: array<string, string>}> */
    public static function accountsWithoutALink(): iterable
    {
        yield 'staff' => [['type' => 'admin']];
        yield 'disabled customer' => [['status' => 'disabled']];
    }

    public function test_the_link_shows_no_address_and_the_database_keeps_only_a_hash(): void
    {
        $user = $this->account('huda@example.com');
        $token = Password::createToken($user);
        $sealed = (new PasswordResetLink($user->id, $token))->sealed();

        $this->assertMatchesRegularExpression('/^[A-Za-z0-9_-]+$/', $sealed);
        $this->assertStringNotContainsString('huda', base64_decode(strtr($sealed, '-_', '+/')));
        $this->assertStringNotContainsString($token, base64_decode(strtr($sealed, '-_', '+/')));
        $this->assertStringNotContainsString($token, json_encode(DB::table('password_reset_tokens')->get()));
        $this->reset($sealed)->assertOk();
    }

    public function test_an_email_whose_link_is_no_longer_valid_does_not_go_out(): void
    {
        $user = $this->account('huda@example.com');
        $replaced = new PasswordResetMail(new PasswordResetLink($user->id, Password::createToken($user)));
        $latest = new PasswordResetMail(new PasswordResetLink($user->id, Password::createToken($user)));

        Mail::to($user->email)->send($replaced);
        $this->assertCount(0, $this->emailsTo('huda@example.com'));
        Mail::to($user->email)->send($latest);
        $this->assertCount(1, $this->emailsTo('huda@example.com'));
        // Sending was down for longer than the link lives.
        $this->travel(61)->minutes();
        Mail::to($user->email)->send($latest);
        $this->assertCount(1, $this->emailsTo('huda@example.com'));
    }

    public function test_the_email_follows_the_language_of_the_site(): void
    {
        $this->account('huda@example.com');

        $this->requestLink('huda@example.com', 'en');
        $english = $this->emailsTo('huda@example.com')->last();
        $this->assertSame('Choose a new password for your Damascene Art account', $english->getSubject());
        $this->assertStringContainsString('dir="ltr"', $english->getHtmlBody());
        $this->assertStringContainsString('valid for one hour', $english->getHtmlBody());
        $this->assertStringContainsString('ignore this email', $english->getHtmlBody());

        $this->requestLink('huda@example.com', 'ar');
        $this->assertStringContainsString('dir="rtl"', $this->emailsTo('huda@example.com')->last()->getHtmlBody());
    }

    private function assertRefused(string $token): void
    {
        $this->reset($token, 'refused-password')->assertStatus(410)
            ->assertExactJson(['message' => 'This link does not work any more.', 'code' => 'link_invalid']);
    }

    private function requestLink(string $email, string $language = 'ar'): TestResponse
    {
        return $this->postJson('/api/customers/password-reset-link', ['email' => $email], ['Accept-Language' => $language]);
    }

    private function check(mixed $token): TestResponse
    {
        return $this->postJson('/api/customers/password-reset/check', ['token' => $token]);
    }

    private function reset(?string $token, string $password = 'new-password', ?string $confirmation = null): TestResponse
    {
        return $this->postJson('/api/customers/password-reset', [
            'token' => $token, 'password' => $password, 'password_confirmation' => $confirmation ?? $password,
        ]);
    }

    /** What the page behind the latest emailed link sends. It is behind the #, which no server sees. */
    private function linkSentTo(string $address): string
    {
        $email = $this->emailsTo($address)->last();
        $this->assertNotNull($email, "no email to {$address}");
        $this->assertSame(1, preg_match('~/reset-password#([A-Za-z0-9_-]+)"~', $email->getHtmlBody(), $link), 'no password link in the email');

        return $link[1];
    }
}
