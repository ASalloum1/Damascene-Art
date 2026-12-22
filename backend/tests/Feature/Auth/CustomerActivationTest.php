<?php

namespace Tests\Feature\Auth;

use App\Mail\StoreMail;
use App\Models\Admin;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Hashing\BcryptHasher;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mime\Email;
use Tests\TestCase;

/**
 * Sign-up answers the same for every email, and an account opens only from the link sent to it
 * (#383, ADR 0055). The emails are read from the in-memory mailer, after the queue ran them.
 */
class CustomerActivationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->bootstrapCustomerCsrf();
    }

    public function test_a_new_customer_signs_in_only_after_opening_the_emailed_link(): void
    {
        $this->signUp('huda@example.com');

        $this->signIn('huda@example.com')->assertForbidden()->assertJsonPath('code', 'not_activated');
        $this->getJson('/api/customers/me')->assertUnauthorized();

        $this->activate($this->linkSentTo('huda@example.com'))
            ->assertOk()->assertExactJson(['data' => ['status' => 'activated']]);
        $this->signIn('huda@example.com')->assertOk()->assertJsonPath('data.user.first_name', 'Huda');
    }

    /**
     * Status, body and header names are compared with those of a new address.
     */
    #[DataProvider('addressesWithAnAccount')]
    public function test_sign_up_answers_the_same_for_an_address_that_has_an_account(array $account, array $subjects): void
    {
        $new = $this->signUp('new@example.com')->assertStatus(202)->assertExactJson(['message' => 'Check your email to continue.']);
        $before = $this->account('known@example.com', $account)->fresh()->getAttributes();

        // Typed with other letter case and spaces, as sign-in accepts it.
        $known = $this->signUp(' Known@Example.com ', ['password' => 'another-password']);

        $this->assertSame($new->getStatusCode(), $known->getStatusCode());
        $this->assertSame($new->getContent(), $known->getContent());
        $this->assertSame(array_keys($new->headers->all()), array_keys($known->headers->all()));
        $this->assertSame($subjects, $this->emailsTo('known@example.com')->map->getSubject()->all());
        $this->assertCount(1, $this->emailsTo('new@example.com'));
        $this->assertSame(2, User::query()->count());
        // Only an account waiting for activation takes the new details and password.
        $after = User::whoseEmailIs('known@example.com')->sole()->getAttributes();
        if ($account === ['activated_at' => null]) {
            $this->assertNotSame($before['password'], $after['password']);
        } else {
            $this->assertSame($before, $after);
        }
    }

    /** @return iterable<string, array{0: array<string, mixed>, 1: list<string>}> */
    public static function addressesWithAnAccount(): iterable
    {
        yield 'activated customer' => [[], ['لديك حساب في الفن الدمشقي']];
        yield 'customer not activated yet' => [['activated_at' => null], ['فعّل حسابك في الفن الدمشقي']];
        yield 'disabled customer' => [['status' => 'disabled'], []];
        yield 'disabled customer not activated yet' => [['status' => 'disabled', 'activated_at' => null], []];
        yield 'staff' => [['type' => 'admin'], []];
        yield 'staff account without an activation time' => [['type' => 'admin', 'activated_at' => null], []];
    }

    public function test_signing_up_again_changes_nothing_in_an_activated_account(): void
    {
        $before = $this->account('huda@example.com')->fresh()->getAttributes();

        $this->signUp('huda@example.com', ['first_name' => 'Intruder', 'password' => 'intruder-password']);

        $this->assertSame($before, User::whoseEmailIs('huda@example.com')->sole()->getAttributes());
        $email = $this->emailsTo('huda@example.com')->sole();
        $this->assertStringContainsString('href="'.config('app.storefront_url').'/login"', $email->getHtmlBody());
        $this->assertStringNotContainsString('/activate', $email->getHtmlBody());
    }

    public function test_signing_up_again_before_activation_replaces_the_details_the_password_and_the_link(): void
    {
        $this->signUp('huda@example.com');
        $old = $this->linkSentTo('huda@example.com');

        $this->signUp('HUDA@example.com', ['first_name' => 'Huda Maria', 'phone' => '0999111222', 'address' => 'Homs', 'password' => 'second-password']);

        $this->activate($old)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->signIn('huda@example.com', 'second-password')->assertForbidden();
        $this->activate($this->linkSentTo('huda@example.com'))->assertOk();
        $this->signIn('huda@example.com')->assertUnauthorized();
        $this->signIn('huda@example.com', 'second-password')->assertOk()
            ->assertJsonPath('data.user.first_name', 'Huda Maria')
            ->assertJsonPath('data.user.phone', '0999111222')
            ->assertJsonPath('data.user.address', 'Homs');
        $this->assertDatabaseCount('customers', 1);
    }

    public function test_a_sign_up_that_loses_a_race_for_the_address_answers_as_usual(): void
    {
        // Another request stores the same address between this one's look-up and its insert.
        $raced = false;
        DB::listen(function (QueryExecuted $query) use (&$raced): void {
            if (! $raced && str_contains($query->sql, 'LOWER(email)')) {
                $raced = true;
                $this->account('huda@example.com', ['activated_at' => null]);
            }
        });

        $this->signUp('huda@example.com', ['password' => 'second-password'])
            ->assertStatus(202)->assertExactJson(['message' => 'Check your email to continue.']);

        $this->assertDatabaseCount('users', 1);
        $this->activate($this->linkSentTo('huda@example.com'))->assertOk();
        $this->signIn('huda@example.com', 'second-password')->assertOk();
    }

    /** The password hash is nearly all of a sign-up's time, so each branch makes exactly one. */
    #[DataProvider('addressesWithAnAccount')]
    public function test_sign_up_takes_the_same_work_for_every_address(array $account, array $subjects): void
    {
        $this->account('known@example.com', $account);
        Mail::fake();
        $work = [];
        foreach (['new@example.com', 'known@example.com'] as $address) {
            $hashes = $this->passwordHashesDuring(fn () => $this->signUp($address));
            $work[] = [$hashes, Mail::queued(StoreMail::class)->count()];
        }

        $this->assertSame([[1, 1], [1, 2]], $work);
    }

    public function test_a_link_works_for_24_hours_and_an_expired_one_can_be_replaced(): void
    {
        $this->signUp('huda@example.com');
        $first = $this->linkSentTo('huda@example.com');

        $this->travel(24)->hours();
        $this->activate($first)->assertStatus(410)->assertJsonPath('code', 'link_expired');
        $this->signIn('huda@example.com')->assertForbidden();

        $this->bootstrapCustomerCsrf();
        $this->requestLink('huda@example.com')->assertStatus(202);
        $this->travel(23)->hours();
        $this->bootstrapCustomerCsrf();
        $this->activate($this->linkSentTo('huda@example.com'))->assertOk();
    }

    public function test_opening_the_link_again_says_that_the_account_is_active(): void
    {
        $this->signUp('huda@example.com');
        $token = $this->linkSentTo('huda@example.com');
        $this->activate($token)->assertOk();

        $this->activate($token)->assertOk()->assertExactJson(['data' => ['status' => 'already_active']]);
        $this->travel(25)->hours();
        $this->bootstrapCustomerCsrf();
        $this->activate($token)->assertOk()->assertExactJson(['data' => ['status' => 'already_active']]);
    }

    public function test_a_link_activates_only_its_own_account_and_only_by_a_request_of_the_page(): void
    {
        $this->signUp('huda@example.com');
        $this->signUp('rana@example.com');
        $token = $this->linkSentTo('huda@example.com');

        $this->get('/api/customers/activation?token='.$token)->assertStatus(405);
        $this->signIn('huda@example.com')->assertForbidden();
        $this->activate($token)->assertOk();
        $this->signIn('rana@example.com')->assertForbidden();
    }

    #[DataProvider('unknownTokens')]
    public function test_a_token_that_no_link_has_is_refused(mixed $token): void
    {
        $this->postJson('/api/customers/activation', ['token' => $token])->assertStatus(410)->assertJsonPath('code', 'link_invalid');
    }

    /** @return iterable<string, array{0: mixed}> */
    public static function unknownTokens(): iterable
    {
        yield 'unknown' => [str_repeat('a', 64)];
        yield 'missing' => [null];
        yield 'not text' => [['a']];
    }

    public function test_the_database_keeps_only_a_hash_of_the_token(): void
    {
        $this->signUp('huda@example.com');
        $token = $this->linkSentTo('huda@example.com');

        $this->assertSame(64, strlen($token));
        $this->assertStringNotContainsString($token, json_encode(DB::table('one_time_links')->get()));
        $this->assertDatabaseHas('one_time_links', ['token_hash' => hash('sha256', $token)]);
    }

    public function test_a_link_does_nothing_once_the_account_is_disabled_or_has_another_address(): void
    {
        $this->signUp('huda@example.com');
        $token = $this->linkSentTo('huda@example.com');
        $user = User::whoseEmailIs('huda@example.com')->sole();

        $user->forceFill(['status' => 'disabled'])->save();
        $this->activate($token)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $user->forceFill(['status' => 'active', 'email' => 'other@example.com'])->save();
        $this->activate($token)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->assertNull($user->fresh()->activated_at);
    }

    #[DataProvider('addressesWithAnAccount')]
    public function test_asking_for_a_new_link_answers_the_same_for_every_address(array $account, array $subjects): void
    {
        $unknown = $this->requestLink('unknown@example.com')->assertStatus(202)
            ->assertExactJson(['message' => 'Check your email to continue.']);
        $this->account('known@example.com', $account);

        $known = $this->requestLink(' KNOWN@example.com');

        $this->assertSame($unknown->getStatusCode(), $known->getStatusCode());
        $this->assertSame($unknown->getContent(), $known->getContent());
        $this->assertSame($subjects, $this->emailsTo('known@example.com')->map->getSubject()->all());
        $this->assertCount(0, $this->emailsTo('unknown@example.com'));
        $this->assertDatabaseCount('users', 1);
    }

    public function test_a_new_link_replaces_the_old_one(): void
    {
        $this->signUp('huda@example.com');
        $old = $this->linkSentTo('huda@example.com');
        $this->requestLink('huda@example.com');

        $this->activate($old)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->activate($this->linkSentTo('huda@example.com'))->assertOk();
        $this->signIn('huda@example.com')->assertOk();
    }

    public function test_a_malformed_address_is_refused(): void
    {
        $this->requestLink('not-an-email')->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')->assertJsonStructure(['errors' => ['email']]);
        $this->requestLink('')->assertStatus(422);
    }

    public function test_past_the_limit_for_one_address_the_answer_stays_and_no_email_goes_out(): void
    {
        config(['auth.account_emails_per_address' => 2]);
        $this->signUp('huda@example.com');
        $general = $this->requestLink('huda@example.com');
        $this->requestLink('huda@example.com');
        $latest = $this->linkSentTo('huda@example.com');
        $this->assertCount(3, $this->emailsTo('huda@example.com'));

        $limited = $this->requestLink('Huda@example.com');

        $this->assertSame($general->getStatusCode(), $limited->getStatusCode());
        $this->assertSame($general->getContent(), $limited->getContent());
        $this->assertCount(3, $this->emailsTo('huda@example.com'));
        $this->requestLink('rana@example.com')->assertStatus(202);
        // The link they already have still works.
        $this->activate($latest)->assertOk();
    }

    public function test_past_the_sign_up_limit_for_one_address_the_old_link_cannot_open_the_new_details(): void
    {
        config(['auth.account_emails_per_address' => 1]);
        $this->signUp('huda@example.com', ['password' => 'stranger-password'])->assertStatus(202);
        $strangersLink = $this->linkSentTo('huda@example.com');

        $this->signUp('huda@example.com')->assertStatus(202)->assertExactJson(['message' => 'Check your email to continue.']);

        $this->assertCount(1, $this->emailsTo('huda@example.com'));
        $this->activate($strangersLink)->assertStatus(410);
        // Asking for a link has its own count.
        $this->requestLink('huda@example.com');
        $this->activate($this->linkSentTo('huda@example.com'))->assertOk();
        $this->signIn('huda@example.com')->assertOk();
    }

    public function test_one_device_can_ask_for_links_only_so_often(): void
    {
        config(['auth.account_email_requests_per_minute' => 2]);

        $this->requestLink('one@example.com')->assertStatus(202);
        $this->requestLink('two@example.com')->assertStatus(202);
        $this->requestLink('three@example.com')->assertStatus(429)->assertHeader('Retry-After')
            ->assertExactJson(['error_code' => 'rate_limited', 'message' => 'Too many requests for an email. Try again later.']);
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.2']);
        $this->requestLink('three@example.com')->assertStatus(202);
    }

    public function test_one_device_can_open_links_only_so_often(): void
    {
        config(['auth.account_link_requests_per_minute' => 1]);

        $this->activate('unknown')->assertStatus(410);
        $this->activate('unknown')->assertStatus(429)->assertHeader('Retry-After')->assertJsonPath('error_code', 'rate_limited');
    }

    public function test_the_hourly_limit_of_one_device_counts_too(): void
    {
        config(['auth.account_email_requests_per_hour' => 1]);

        $this->requestLink('one@example.com')->assertStatus(202);
        $this->travel(2)->minutes();
        $this->requestLink('two@example.com')->assertStatus(429);
    }

    #[DataProvider('refusedSignIns')]
    public function test_sign_in_mentions_activation_only_after_the_correct_password(array $account, string $password, int $status, ?string $code): void
    {
        $this->account('huda@example.com', ['activated_at' => null, ...$account]);

        $this->signIn('huda@example.com', $password)->assertStatus($status)->assertJsonPath('code', $code);
        $this->assertDatabaseMissing('sessions', ['user_id' => User::query()->sole()->id]);
        $this->getJson('/api/customers/me')->assertUnauthorized();
    }

    /** @return iterable<string, array{0: array<string, mixed>, 1: string, 2: int, 3: string|null}> */
    public static function refusedSignIns(): iterable
    {
        yield 'correct password' => [[], 'password123', 403, 'not_activated'];
        yield 'wrong password' => [[], 'wrong-password', 401, null];
        yield 'disabled account' => [['status' => 'disabled'], 'password123', 403, 'account_disabled'];
        yield 'staff account' => [['type' => 'admin'], 'password123', 403, 'wrong_portal'];
    }

    public function test_the_emails_follow_the_language_of_the_site(): void
    {
        $this->signUp('huda@example.com', [], 'en');
        $activation = $this->emailsTo('huda@example.com')->sole();
        $this->assertSame('Activate your Damascene Art account', $activation->getSubject());
        $this->assertStringContainsString('dir="ltr"', $activation->getHtmlBody());
        $this->assertStringContainsString('ignore this email', $activation->getHtmlBody());
        // What a stranger typed into the form is not sent to the address.
        $this->assertStringNotContainsString('Huda', $activation->getHtmlBody());

        $this->account('rana@example.com');
        $this->signUp('rana@example.com', [], 'ar');
        $this->assertStringContainsString('dir="rtl"', $this->emailsTo('rana@example.com')->sole()->getHtmlBody());
        $this->requestLink('huda@example.com', 'ar');
        $this->assertSame('فعّل حسابك في الفن الدمشقي', $this->emailsTo('huda@example.com')->last()->getSubject());
    }

    /** The same leak on the sign-in page: an unknown address must cost as much as a wrong password. */
    public function test_a_refused_sign_in_takes_the_same_work_for_every_address(): void
    {
        $this->account('known@example.com');

        $this->assertSame(1, $this->passwordHashesDuring(fn () => $this->signIn('known@example.com', 'wrong-password')->assertUnauthorized()));
        $this->assertSame(1, $this->passwordHashesDuring(fn () => $this->signIn('unknown@example.com', 'wrong-password')->assertUnauthorized()));
    }

    /** How often a password was hashed, to store or to compare it: both take the same long time. */
    private function passwordHashesDuring(callable $request): int
    {
        $hashes = 0;
        $counting = new class(['rounds' => 4], $hashes) extends BcryptHasher
        {
            public function __construct(array $options, private int &$hashes)
            {
                parent::__construct($options);
            }

            public function make($value, array $options = [])
            {
                $this->hashes++;

                return parent::make($value, $options);
            }

            public function check($value, $hashedValue, array $options = [])
            {
                $this->hashes++;

                return parent::check($value, $hashedValue, $options);
            }
        };
        Hash::extend('counting', fn (): BcryptHasher => $counting);
        Hash::forgetDrivers();
        config(['hashing.driver' => 'counting']);
        $request();

        return $hashes;
    }

    private function account(string $email, array $details = []): User
    {
        $user = User::factory()->make(['email' => $email, 'type' => 'customers', 'password' => 'password123'])->forceFill($details);
        $user->save();
        $user->type === 'admin' ? Admin::query()->create(['user_id' => $user->id]) : Customer::query()->create(['user_id' => $user->id]);

        return $user;
    }

    private function signUp(string $email, array $data = [], string $language = 'ar'): TestResponse
    {
        return $this->postJson('/api/customers/register', [
            'first_name' => 'Huda', 'last_name' => 'Haddad', 'phone' => '0999000243', 'email' => $email,
            'password' => 'password123', 'password_confirmation' => $data['password'] ?? 'password123',
            'address' => 'Damascus', ...$data,
        ], ['Accept-Language' => $language]);
    }

    private function signIn(string $email, string $password = 'password123'): TestResponse
    {
        return $this->postJson('/api/customers/login', ['email' => $email, 'password' => $password]);
    }

    private function requestLink(string $email, string $language = 'ar'): TestResponse
    {
        return $this->postJson('/api/customers/activation-link', ['email' => $email], ['Accept-Language' => $language]);
    }

    private function activate(string $token): TestResponse
    {
        return $this->postJson('/api/customers/activation', ['token' => $token]);
    }

    /** @return Collection<int, Email> */
    private function emailsTo(string $address): Collection
    {
        return Mail::mailer()->getSymfonyTransport()->messages()
            ->map(fn ($sent) => $sent->getOriginalMessage())
            ->filter(fn (Email $email): bool => $email->getTo()[0]->getAddress() === $address)
            ->values();
    }

    /** The one-time token in the latest activation email. It is behind the #, which no server sees. */
    private function linkSentTo(string $address): string
    {
        $email = $this->emailsTo($address)->last();
        $this->assertNotNull($email, "no email to {$address}");
        $this->assertSame(1, preg_match('~/activate#([A-Za-z0-9]+)"~', $email->getHtmlBody(), $link), 'no activation link in the email');

        return $link[1];
    }
}
