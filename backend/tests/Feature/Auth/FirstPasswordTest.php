<?php

namespace Tests\Feature\Auth;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CustomerAccountSteps;
use Tests\Concerns\GoogleSignInSteps;
use Tests\TestCase;

/** #392 (ADR 0057): a customer who came with Google makes a password on the account page. */
class FirstPasswordTest extends TestCase
{
    use CustomerAccountSteps;
    use GoogleSignInSteps;
    use RefreshDatabase;

    private const LINK = '/api/customers/profile/password-link';

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpGoogle();
    }

    public function test_the_account_says_whether_it_has_a_password_and_nothing_more_about_it(): void
    {
        $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.has_password', false);
        $this->assertSame(false, $this->accountData()['has_password']);
        $this->postJson('/api/customers/logout')->assertNoContent();

        $this->signInPortal($this->account('rana@example.com'));
        $account = $this->accountData();
        $this->assertSame(true, $account['has_password']);
        $this->assertSame(['has_password'], array_values(preg_grep('/password/', array_keys($account))));
        $this->assertStringNotContainsString('$2y$', json_encode($account));
    }

    public function test_the_link_goes_to_the_accounts_own_email_and_gives_it_a_password(): void
    {
        $this->account('rana@example.com');
        $id = $this->signInWithGoogle()->json('data.user.id');

        $this->postJson(self::LINK, ['email' => 'rana@example.com'])->assertAccepted();
        $this->assertCount(1, $this->sentEmails());
        $this->postJson('/api/customers/password-reset', [
            'token' => $this->linkSentTo('huda_haddad@gmail.com', 'reset-password'),
            'password' => 'first-password-1', 'password_confirmation' => 'first-password-1',
        ])->assertOk();

        // Every session ends, as after any new password.
        $this->getJson('/api/customers/me')->assertUnauthorized();
        $this->bootstrapCustomerCsrf();
        $this->signIn('huda_haddad@gmail.com', 'first-password-1')->assertOk()
            ->assertJsonPath('data.user.id', $id)->assertJsonPath('data.user.has_password', true);
        $this->bootstrapCustomerCsrf();
        $this->signInWithGoogle()->assertOk()
            ->assertJsonPath('data.user.id', $id)->assertJsonPath('data.user.has_password', true);
    }

    public function test_the_email_is_in_the_language_of_the_page(): void
    {
        $this->signInWithGoogle();
        foreach (['ar' => 'اختر كلمة مرور جديدة', 'en' => 'Choose a new password'] as $language => $subject) {
            $this->postJson(self::LINK, [], ['Accept-Language' => $language])->assertAccepted();
            $this->assertStringContainsString($subject, $this->emailsTo('huda_haddad@gmail.com')->last()->getSubject());
        }
    }

    /** The public page never tells that its limit is reached (ADR 0055). Here the reader owns the address. */
    public function test_past_the_limit_of_the_address_the_customer_is_told_that_nothing_was_sent(): void
    {
        config(['auth.account_emails_per_address' => 2]);
        $this->signInWithGoogle();
        $this->postJson('/api/customers/password-reset-link', ['email' => 'huda_haddad@gmail.com'])->assertAccepted();
        $this->postJson(self::LINK)->assertAccepted();

        $this->postJson(self::LINK)->assertTooManyRequests()
            ->assertExactJson(['error_code' => 'rate_limited', 'message' => 'Too many requests for an email. Try again later.']);
        $this->assertCount(2, $this->emailsTo('huda_haddad@gmail.com'));
        $this->postJson('/api/customers/password-reset/check', ['token' => $this->linkSentTo('huda_haddad@gmail.com', 'reset-password')])
            ->assertNoContent();
    }

    public function test_one_device_has_one_limit_for_both_ways_to_ask(): void
    {
        config(['auth.account_email_requests_per_minute' => 1]);
        $this->signInWithGoogle();
        $this->postJson('/api/customers/password-reset-link', ['email' => 'rana@example.com'])->assertAccepted();

        $this->postJson(self::LINK)->assertTooManyRequests()->assertJsonPath('error_code', 'rate_limited');
        $this->assertCount(0, $this->sentEmails());
    }

    public function test_only_a_signed_in_customer_can_ask(): void
    {
        $this->postJson(self::LINK)->assertUnauthorized();
        $this->assertCount(0, $this->sentEmails());
    }

    private function accountData(): array
    {
        return $this->getJson('/api/customers/me')->assertOk()->json('data.user');
    }
}
