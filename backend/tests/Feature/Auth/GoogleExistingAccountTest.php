<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Services\backoffice\BackofficeService;
use Closure;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CustomerAccountSteps;
use Tests\Concerns\GoogleSignInSteps;
use Tests\TestCase;

/**
 * #391 (ADR 0057): «الدخول عبر Google» with an email that already has an account here, or that Google
 * does not vouch for. Nobody gets a second account, and nobody gets into somebody else's.
 */
class GoogleExistingAccountTest extends TestCase
{
    use CustomerAccountSteps;
    use GoogleSignInSteps;
    use RefreshDatabase;

    /** Google vouches for a Gmail address (huda_haddad@gmail.com, the stand-in's default) but not for this one. */
    private const YAHOO = ['sub' => '200', 'email' => 'rana@example.com'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpGoogle();
    }

    // Google vouches for the address.

    public function test_google_opens_the_account_that_the_address_has_and_its_password_stays(): void
    {
        $account = $this->account('Huda_Haddad@gmail.com', ['phone' => '0999000391', 'address' => 'Homs']);

        $this->signInWithGoogle(['email' => 'huda_haddad@gmail.com'])->assertOk()
            ->assertJsonPath('data.user.id', $account->id)
            ->assertJsonPath('data.user.first_name', $account->first_name)
            ->assertJsonPath('data.user.phone', '0999000391')
            ->assertJsonPath('data.user.address', 'Homs');

        $this->fromAnotherBrowser(fn () => $this->signIn('huda_haddad@gmail.com')->assertOk()->assertJsonPath('data.user.id', $account->id));
        // From now on by Google's own number for the person, whatever the address becomes.
        $account->update(['email' => 'huda@example.com']);
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.id', $account->id));
        $this->assertDatabaseCount('users', 1);
        $this->assertCount(0, $this->sentEmails());
    }

    public function test_google_activates_an_account_that_waits_and_ends_what_was_set_up_before(): void
    {
        $this->signUp('huda_haddad@gmail.com', ['first_name' => 'Stranger', 'password' => 'strangers-password', 'phone' => '0999000391', 'address' => 'Homs']);
        $activation = $this->linkSentTo('huda_haddad@gmail.com', 'activate');
        $this->postJson('/api/customers/password-reset-link', ['email' => 'huda_haddad@gmail.com'])->assertAccepted();
        $password = $this->linkSentTo('huda_haddad@gmail.com', 'reset-password');

        $this->signInWithGoogle()->assertOk()
            ->assertJsonPath('data.user.first_name', 'Stranger')
            ->assertJsonPath('data.user.phone', '0999000391')
            ->assertJsonPath('data.user.address', 'Homs');

        $this->fromAnotherBrowser(function () use ($activation, $password): void {
            $this->signIn('huda_haddad@gmail.com', 'strangers-password')->assertUnauthorized();
            $this->activate($activation)->assertGone()->assertJsonPath('code', 'link_invalid');
            $this->resetPassword($password)->assertGone();
            $this->signInWithGoogle()->assertOk();
        });
        $this->assertDatabaseCount('users', 1);
        $this->assertCount(2, $this->sentEmails());
    }

    public function test_a_sign_up_that_stores_the_address_at_the_same_moment_makes_no_second_account(): void
    {
        $raced = false;
        DB::listen(function (QueryExecuted $query) use (&$raced): void {
            if (! $raced && str_contains($query->sql, 'LOWER(email)')) {
                $raced = true;
                $this->account('huda_haddad@gmail.com', ['activated_at' => null]);
            }
        });

        $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.email', 'huda_haddad@gmail.com');
        $this->assertDatabaseCount('users', 1);
    }

    // Google does not vouch for the address, and the account is active: its password, once.

    public function test_the_password_is_asked_once_and_then_google_opens_the_account_alone(): void
    {
        $account = $this->account('Rana@example.com');

        $state = $this->askedForPassword();
        $this->getJson('/api/customers/me')->assertUnauthorized();
        $this->openWithGoogle($state, 'password123')->assertOk()->assertJsonPath('data.user.id', $account->id);

        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle(self::YAHOO)->assertOk()->assertJsonPath('data.user.id', $account->id));
        $this->fromAnotherBrowser(fn () => $this->signIn('rana@example.com')->assertOk());
        $this->assertDatabaseCount('users', 1);
        $this->assertCount(0, $this->sentEmails());
    }

    public function test_a_wrong_password_links_nothing_and_can_be_corrected(): void
    {
        $this->account('rana@example.com');
        $before = $this->accountRow();

        $state = $this->askedForPassword();
        foreach (['wrong-password', '', ['password123']] as $wrong) {
            $this->assertWrongPassword($this->openWithGoogle($state, $wrong));
        }
        $this->assertSame($before, $this->accountRow());
        $this->fromAnotherBrowser(fn () => $this->askedForPassword());

        $this->openWithGoogle($state, 'password123')->assertOk();
        $this->fromAnotherBrowser(fn () => $this->assertExpired($this->openWithGoogle($state, 'password123')));
    }

    public function test_the_password_step_belongs_to_the_browser_that_pressed_the_button(): void
    {
        $this->account('rana@example.com');
        $state = $this->askedForPassword();

        $this->fromAnotherBrowser(function () use ($state): void {
            $this->assertExpired($this->openWithGoogle($state, 'password123'));
            $this->startGoogle()->assertOk();
            $this->assertExpired($this->openWithGoogle($state, 'password123'));
        });
        $this->openWithGoogle($state, 'password123')->assertOk();
    }

    /** Ten minutes after Google's answer, however often the customer tries. */
    public function test_the_password_step_is_over_after_a_short_time(): void
    {
        $this->account('rana@example.com');
        $this->freezeTime();
        $state = $this->askedForPassword();

        $this->travel(9)->minutes();
        $this->assertWrongPassword($this->openWithGoogle($state, 'wrong-password'));
        $this->openWithGoogle($state)->assertConflict();
        $this->travel(1)->minutes();
        $this->assertExpired($this->openWithGoogle($state, 'password123'));
        $this->getJson('/api/customers/me')->assertUnauthorized();
    }

    public function test_passwords_can_be_tried_as_often_as_at_sign_in(): void
    {
        config(['auth.portal_login_per_minute' => 3]);
        $this->account('rana@example.com');
        $state = $this->askedForPassword();
        $this->openWithGoogle($state, 'wrong-password')->assertUnauthorized();
        $this->openWithGoogle($state, 'wrong-password')->assertUnauthorized();

        $this->openWithGoogle($state, 'password123')->assertTooManyRequests();
        $this->travel(61)->seconds();
        $this->openWithGoogle($state, 'password123')->assertOk();
    }

    /** What an account is, only somebody who has proven that it is theirs may hear. */
    #[DataProvider('closedAccounts')]
    public function test_the_reason_why_an_account_is_closed_comes_only_after_its_password(array $details, string $code): void
    {
        $this->account('rana@example.com', $details);
        $before = $this->accountRow();
        $state = $this->askedForPassword();
        $this->assertWrongPassword($this->openWithGoogle($state, 'wrong-password'));

        $this->openWithGoogle($state, 'password123')->assertForbidden()->assertJsonPath('code', $code);

        $this->assertSame($before, $this->accountRow());
        $this->assertExpired($this->openWithGoogle($state, 'password123'));
        $this->askedForPassword();
    }

    /** @return iterable<string, array{0: array<string, mixed>, 1: string}> */
    public static function closedAccounts(): iterable
    {
        yield 'staff' => [['type' => 'admin'], 'wrong_portal'];
        yield 'disabled customer' => [['status' => 'disabled'], 'account_disabled'];
        yield 'disabled customer not activated yet' => [['status' => 'disabled', 'activated_at' => null], 'account_disabled'];
    }

    /** Neither the answer nor its time tells what kind of account the address has. */
    #[TestWith([[]])]
    #[TestWith([['type' => 'admin']])]
    #[TestWith([['status' => 'disabled']])]
    #[TestWith([['password' => null]])]
    public function test_a_wrong_password_takes_the_same_work_for_every_account(array $details): void
    {
        $this->account('rana@example.com', $details);
        $state = $this->askedForPassword();

        $hashes = $this->passwordHashesDuring(fn () => $this->assertWrongPassword($this->openWithGoogle($state, 'wrong-password')));

        $this->assertSame(1, $hashes);
    }

    #[TestWith([true])]
    #[TestWith([false])]
    public function test_remember_me_outlives_the_password_step(bool $remember): void
    {
        $this->account('rana@example.com');

        $session = $this->openWithGoogle($this->askedForPassword(data: ['remember' => $remember]), 'password123')
            ->assertOk()->getCookie('damascene_customer_session', false);

        $this->assertSame($remember, $session->getExpiresTime() > 0);
    }

    // Google does not vouch for the address, and nobody has activated the account: the emailed link, once.

    public function test_a_new_customer_opens_the_emailed_link_once_and_then_google_opens_the_account(): void
    {
        $this->assertEmailMustBeOpened($this->signInWithGoogle(self::YAHOO));
        $this->getJson('/api/customers/me')->assertUnauthorized();

        $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();
        $this->getJson('/api/customers/me')->assertUnauthorized();
        $id = $this->signInWithGoogle(self::YAHOO)->assertOk()->assertJsonPath('data.user.first_name', 'Huda')->json('data.user.id');

        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle(self::YAHOO)->assertOk()->assertJsonPath('data.user.id', $id));
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('customers', 1);
        $this->assertCount(1, $this->sentEmails());
    }

    #[TestWith(['ar', 'فعّل حسابك على Damascene Art'])]
    #[TestWith(['en', 'Activate your Damascene Art account'])]
    public function test_the_activation_email_is_the_usual_one_in_the_language_of_the_site(string $language, string $subject): void
    {
        $this->withHeader('Accept-Language', $language)->signInWithGoogle(self::YAHOO);

        $this->assertSame($subject, $this->emailsTo('rana@example.com')->sole()->getSubject());
    }

    /** The link in the inbox goes on working. Once it is over, the press sends another. */
    public function test_a_press_before_the_link_is_opened_leads_back_to_the_email(): void
    {
        $this->signInWithGoogle(self::YAHOO);
        $link = $this->linkSentTo('rana@example.com', 'activate');

        $this->assertEmailMustBeOpened($this->signInWithGoogle(self::YAHOO));
        $this->assertCount(1, $this->sentEmails());
        $this->travel(24)->hours();
        $this->assertEmailMustBeOpened($this->signInWithGoogle(self::YAHOO));
        $this->assertCount(2, $this->sentEmails());

        $this->activate($link)->assertGone();
        $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();
        $this->signInWithGoogle(self::YAHOO)->assertOk();
    }

    /** Password first, then Google: whoever chose that password has not proven the address. */
    public function test_google_ends_the_password_and_the_links_of_an_account_that_waits(): void
    {
        $this->signUp('Rana@example.com', ['password' => 'earlier-password', 'phone' => '0999000391', 'address' => 'Homs', 'first_name' => 'Rana']);
        $activation = $this->linkSentTo('rana@example.com', 'activate');
        $this->postJson('/api/customers/password-reset-link', ['email' => 'rana@example.com'])->assertAccepted();
        $password = $this->linkSentTo('rana@example.com', 'reset-password');

        $this->assertEmailMustBeOpened($this->signInWithGoogle(self::YAHOO));

        $this->activate($activation)->assertGone()->assertJsonPath('code', 'link_invalid');
        $this->resetPassword($password)->assertGone();
        $this->signIn('rana@example.com', 'earlier-password')->assertUnauthorized();
        $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();
        $this->signIn('rana@example.com', 'earlier-password')->assertUnauthorized();
        $this->signInWithGoogle(self::YAHOO)->assertOk()
            ->assertJsonPath('data.user.first_name', 'Rana')
            ->assertJsonPath('data.user.phone', '0999000391')
            ->assertJsonPath('data.user.address', 'Homs');
        $this->assertDatabaseCount('users', 1);
    }

    /** Google first, then a password: the account goes to whoever opens the link, with that password alone. */
    public function test_signing_up_with_a_password_ends_the_link_that_google_left_on_an_account_that_waits(): void
    {
        $this->signInWithGoogle(self::YAHOO);
        $googles = $this->linkSentTo('rana@example.com', 'activate');
        $this->signUp('rana@example.com', ['first_name' => 'Rana', 'password' => 'later-password']);

        $this->activate($googles)->assertGone();
        $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();

        $this->openWithGoogle($this->askedForPassword(), 'later-password')->assertOk()->assertJsonPath('data.user.first_name', 'Rana');
    }

    /** The same through «نسيت كلمة المرور؟», which activates the account too. */
    public function test_a_password_from_an_emailed_link_ends_the_link_that_google_left_on_an_account_that_waits(): void
    {
        $this->signInWithGoogle(self::YAHOO);
        $this->postJson('/api/customers/password-reset-link', ['email' => 'rana@example.com'])->assertAccepted();
        $this->resetPassword($this->linkSentTo('rana@example.com', 'reset-password'))->assertOk();

        $this->openWithGoogle($this->askedForPassword(), 'new-password')->assertOk();
    }

    public function test_the_latest_google_account_is_the_one_that_the_link_activates(): void
    {
        $this->signInWithGoogle(self::YAHOO);
        $first = $this->linkSentTo('rana@example.com', 'activate');
        $this->assertEmailMustBeOpened($this->signInWithGoogle(['sub' => '300', 'email' => 'rana@example.com']));

        $this->activate($first)->assertGone();
        $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();

        $this->askedForPassword();
        $this->signInWithGoogle(['sub' => '300', 'email' => 'rana@example.com'])->assertOk();
    }

    /** A Gmail address that somebody else's Google account named before Gmail knew it, say. */
    public function test_google_vouching_for_the_address_wins_over_a_google_account_that_waits(): void
    {
        $this->signInWithGoogle(self::YAHOO);
        $link = $this->linkSentTo('rana@example.com', 'activate');

        $id = $this->signInWithGoogle(['sub' => '300', 'email' => 'rana@example.com', 'hd' => 'example.com'])->assertOk()->json('data.user.id');

        $this->fromAnotherBrowser(function () use ($link, $id): void {
            $this->activate($link)->assertGone();
            $this->askedForPassword();
            $this->signInWithGoogle(['sub' => '300', 'email' => 'rana@example.com', 'hd' => 'example.com'])->assertOk()->assertJsonPath('data.user.id', $id);
        });
    }

    public function test_a_google_account_whose_address_changed_is_not_held_by_an_account_that_waits(): void
    {
        $this->signInWithGoogle(self::YAHOO);

        $this->assertEmailMustBeOpened($this->signInWithGoogle([...self::YAHOO, 'email' => 'rana_new@example.com']), 'rana_new@example.com');
        $this->signInWithGoogle([...self::YAHOO, 'email' => 'rana_new@gmail.com'])->assertOk()->assertJsonPath('data.user.email', 'rana_new@gmail.com');
    }

    /** The page says the same, and the password and links from before end all the same. */
    public function test_past_the_limit_of_an_address_no_email_goes_out_and_the_answer_stays(): void
    {
        config(['auth.account_emails_per_address' => 1]);
        $this->signUp('rana@example.com');
        $link = $this->linkSentTo('rana@example.com', 'activate');

        $this->assertEmailMustBeOpened($this->signInWithGoogle(self::YAHOO));

        $this->assertCount(1, $this->sentEmails());
        $this->activate($link)->assertGone();
        $this->postJson('/api/customers/activation-link', ['email' => 'rana@example.com'])->assertAccepted();
        $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();
        $this->signInWithGoogle(self::YAHOO)->assertOk();
    }

    /** #392 brings the picture the first time that Google opens the account, however the address was proven. */
    #[TestWith([true])]
    #[TestWith([false])]
    public function test_the_picture_comes_after_the_address_is_proven(bool $byPassword): void
    {
        $claims = [...self::YAHOO, 'picture' => 'https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c'];
        if ($byPassword) {
            $this->account('rana@example.com');
            $opened = $this->openWithGoogle($this->askedForPassword($claims), 'password123');
        } else {
            // Without a picture yet, so that a press which opens nothing would show if it counted as the first time.
            $this->signInWithGoogle(self::YAHOO)->assertForbidden();
            $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();
            $opened = $this->signInWithGoogle($claims);
        }

        $opened->assertOk()->assertJsonPath('data.user.google_picture_waiting', true);
    }

    // The account is linked to another Google account with the same address.

    /** @param  array<string, mixed>  $vouched  what Google adds when it vouches for the address */
    #[TestWith([[]])]
    #[TestWith([['hd' => 'example.com']])]
    public function test_the_link_moves_to_another_google_account_after_the_password(array $vouched): void
    {
        [$old, $new] = [[...self::YAHOO, ...$vouched], [...self::YAHOO, ...$vouched, 'sub' => '300']];
        $id = $this->account('rana@example.com')->id;
        $this->fromAnotherBrowser(fn () => $vouched
            ? $this->signInWithGoogle($old)->assertOk()
            : $this->openWithGoogle($this->askedForPassword($old), 'password123')->assertOk());

        $state = $this->askedForPassword($new);
        $this->assertWrongPassword($this->openWithGoogle($state, 'wrong-password'));
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle($old)->assertOk());
        $this->openWithGoogle($state, 'password123')->assertOk()->assertJsonPath('data.user.id', $id);

        $this->fromAnotherBrowser(function () use ($old, $new): void {
            $this->askedForPassword($old);
            $this->signInWithGoogle($new)->assertOk();
        });
    }

    public function test_the_link_of_an_account_without_a_password_moves_after_forgot_password_gives_it_one(): void
    {
        $id = $this->signInWithGoogle()->assertOk()->json('data.user.id');
        $another = ['sub' => '300', 'email' => 'huda_haddad@gmail.com'];

        $this->fromAnotherBrowser(function () use ($id, $another): void {
            $this->assertWrongPassword($this->openWithGoogle($this->askedForPassword($another), 'anything'));
            $this->postJson('/api/customers/password-reset-link', ['email' => 'huda_haddad@gmail.com'])->assertAccepted();
            $this->resetPassword($this->linkSentTo('huda_haddad@gmail.com', 'reset-password'))->assertOk();
            $this->openWithGoogle($this->askedForPassword($another), 'new-password')->assertOk()->assertJsonPath('data.user.id', $id);
        });
    }

    /** Google's word closes the account as the password does, and links nothing. */
    #[DataProvider('closedAccounts')]
    public function test_a_closed_account_is_not_linked_when_google_vouches_for_its_address(array $details, string $code): void
    {
        $this->account('huda_haddad@gmail.com', $details);
        $before = $this->accountRow();

        $this->signInWithGoogle()->assertForbidden()->assertJsonPath('code', $code);

        $this->assertSame($before, $this->accountRow());
    }

    // Whoever takes an account over by its inbox is alone in it.

    /** Somebody whose old Google account still names the address got into it, or signed up with it first. */
    #[DataProvider('waysToLinkWithoutGooglesWord')]
    public function test_a_password_from_the_inbox_ends_a_link_that_google_does_not_vouch_for(Closure $link): void
    {
        $this->fromAnotherBrowser(function () use ($link): void {
            $link($this);
            $this->signInWithGoogle(self::YAHOO)->assertOk();
        });

        $this->postJson('/api/customers/password-reset-link', ['email' => 'rana@example.com'])->assertAccepted();
        $this->resetPassword($this->linkSentTo('rana@example.com', 'reset-password'))->assertOk();

        $this->openWithGoogle($this->askedForPassword(), 'new-password')->assertOk();
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle(self::YAHOO)->assertOk());
    }

    /** @return iterable<string, array{0: Closure(self): void}> */
    public static function waysToLinkWithoutGooglesWord(): iterable
    {
        yield 'by the emailed link' => [function (self $test): void {
            $test->signInWithGoogle(self::YAHOO);
            $test->activate($test->linkSentTo('rana@example.com', 'activate'))->assertOk();
        }];
        yield 'by the password' => [function (self $test): void {
            $test->account('rana@example.com');
            $test->openWithGoogle($test->askedForPassword(), 'password123')->assertOk();
            $test->postJson('/api/customers/logout')->assertNoContent();
            $test->bootstrapCustomerCsrf();
        }];
    }

    /** Their Google account has another address by then, which says nothing about this one. */
    #[TestWith([['email' => 'rana_old@example.com']])]
    #[TestWith([['email' => 'rana@company.example', 'hd' => 'company.example']])]
    public function test_a_later_sign_in_with_another_address_at_google_does_not_prove_such_a_link(array $later): void
    {
        $this->account('rana@example.com');
        $this->fromAnotherBrowser(fn () => $this->openWithGoogle($this->askedForPassword(), 'password123')->assertOk());
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle([...self::YAHOO, ...$later])->assertOk());

        $this->postJson('/api/customers/password-reset-link', ['email' => 'rana@example.com'])->assertAccepted();
        $this->resetPassword($this->linkSentTo('rana@example.com', 'reset-password'))->assertOk();

        $this->openWithGoogle($this->askedForPassword(), 'new-password')->assertOk();
    }

    public function test_a_later_sign_in_for_which_google_vouches_proves_such_a_link(): void
    {
        $this->account('rana@example.com');
        $this->fromAnotherBrowser(fn () => $this->openWithGoogle($this->askedForPassword(), 'password123')->assertOk());
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle([...self::YAHOO, 'hd' => 'example.com'])->assertOk());

        $this->postJson('/api/customers/password-reset-link', ['email' => 'rana@example.com'])->assertAccepted();
        $this->resetPassword($this->linkSentTo('rana@example.com', 'reset-password'))->assertOk();

        $this->signInWithGoogle(self::YAHOO)->assertOk();
    }

    public function test_a_password_that_an_admin_sets_ends_such_a_link_too(): void
    {
        $id = $this->account('rana@example.com')->id;
        $this->fromAnotherBrowser(fn () => $this->openWithGoogle($this->askedForPassword(), 'password123')->assertOk());

        app(BackofficeService::class)->resetUserPassword($id, 'admins-password');

        $this->openWithGoogle($this->askedForPassword(), 'admins-password')->assertOk();
    }

    /** They know the earlier one, so nobody is taking the account over. */
    public function test_a_password_that_the_customer_changes_in_the_account_leaves_the_link(): void
    {
        $this->account('rana@example.com');
        $this->openWithGoogle($this->askedForPassword(), 'password123')->assertOk();

        $this->putJson('/api/customers/profile/password', [
            'current_password' => 'password123', 'password' => 'new-password', 'password_confirmation' => 'new-password',
        ])->assertOk();

        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle(self::YAHOO)->assertOk());
    }

    /** The link was never about this address, and without it Google would lead the customer to a second account. */
    public function test_a_password_from_the_inbox_leaves_the_link_of_an_account_with_another_address_by_now(): void
    {
        $this->signInWithGoogle(self::YAHOO);
        $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();
        $id = $this->signInWithGoogle(self::YAHOO)->assertOk()->json('data.user.id');
        $this->putJson('/api/customers/profile', ['email' => 'rana_new@example.com'])->assertOk();
        $this->confirmEmail($this->linkSentTo('rana_new@example.com', 'confirm-email'))->assertOk();

        $this->fromAnotherBrowser(function () use ($id): void {
            $this->postJson('/api/customers/password-reset-link', ['email' => 'rana_new@example.com'])->assertAccepted();
            $this->resetPassword($this->linkSentTo('rana_new@example.com', 'reset-password'))->assertOk();
            $this->signInWithGoogle(self::YAHOO)->assertOk()->assertJsonPath('data.user.id', $id);
        });
        $this->assertDatabaseCount('users', 1);
    }

    /** The link was about the address that the account no longer has, and nobody had proven it. */
    public function test_another_address_from_an_admin_ends_the_link_that_google_left_on_an_account_that_waits(): void
    {
        $this->signInWithGoogle(self::YAHOO);
        app(BackofficeService::class)->updateUser(User::query()->sole()->id, ['email' => 'omar@example.com']);
        $this->postJson('/api/customers/activation-link', ['email' => 'omar@example.com'])->assertAccepted();
        $this->activate($this->linkSentTo('omar@example.com', 'activate'))->assertOk();

        $this->assertEmailMustBeOpened($this->signInWithGoogle(self::YAHOO));
        $this->assertDatabaseCount('users', 2);
    }

    // A new email that waits for its link (ADR 0055).

    public function test_a_confirmed_email_wins_over_the_account_that_google_left_waiting_for_it(): void
    {
        $this->signInPortal($customer = $this->account('omar@example.com'));
        $this->putJson('/api/customers/profile', ['email' => 'rana@example.com'])->assertOk();
        $link = $this->linkSentTo('rana@example.com', 'confirm-email');
        $this->fromAnotherBrowser(fn () => $this->assertEmailMustBeOpened($this->signInWithGoogle(self::YAHOO)));

        $this->confirmEmail($link)->assertOk();

        $this->assertDatabaseCount('users', 1);
        $this->fromAnotherBrowser(fn () => $this->openWithGoogle($this->askedForPassword(), 'password123')
            ->assertOk()->assertJsonPath('data.user.id', $customer->id));
    }

    public function test_an_account_that_google_activated_keeps_its_address_from_a_change_that_waits(): void
    {
        $this->signInPortal($this->account('omar@example.com'));
        $this->fromAnotherBrowser(fn () => $this->signUp('huda_haddad@gmail.com'));
        $this->putJson('/api/customers/profile', ['email' => 'huda_haddad@gmail.com'])->assertOk();
        $link = $this->linkSentTo('huda_haddad@gmail.com', 'confirm-email');

        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.first_name', 'Huda'));

        $this->confirmEmail($link)->assertConflict()->assertJsonPath('code', 'email_taken');
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.first_name', 'Huda'));
    }

    // Somebody is signed in in this browser already: as at sign-in with a password.

    #[TestWith([self::YAHOO, 'rana@example.com'])]
    #[TestWith([['sub' => '100'], 'huda_haddad@gmail.com'])]
    public function test_whoever_is_signed_in_stays_and_nothing_changes(array $claims, string $email): void
    {
        $this->signInPortal($customer = $this->account($email));
        $id = $customer->id;
        $before = User::query()->find($id)->getAttributes();

        $this->signInWithGoogle($claims)->assertOk()->assertJsonPath('data.user.id', $id);
        $this->assertSame($before, User::query()->find($id)->getAttributes());

        $this->account('omar@example.com');
        foreach (['omar@example.com', 'nobody@example.com', 'no_body@gmail.com'] as $another) {
            $this->signInWithGoogle(['sub' => '900', 'email' => $another])->assertConflict()->assertJsonPath('code', 'already_authenticated');
        }
        $this->getJson('/api/customers/me')->assertOk()->assertJsonPath('data.user.id', $id);
        $this->assertDatabaseCount('users', 2);
        $this->assertCount(0, $this->sentEmails());
    }

    /** Google's answer is in, and the account wants its password. Returns the state to send the password with. */
    private function askedForPassword(array $claims = self::YAHOO, array $data = []): string
    {
        $answer = $this->chooseGoogleAccount($this->startGoogle($data), $claims);
        $this->postJson('/api/customers/google/verify', $answer)->assertOk();
        $this->openWithGoogle($answer['state'])->assertConflict()->assertExactJson([
            'message' => 'Enter the password of this account once.', 'code' => 'password_needed', 'email' => $claims['email'],
        ]);

        return $answer['state'];
    }

    private function assertEmailMustBeOpened(TestResponse $response, string $email = 'rana@example.com'): void
    {
        $response->assertForbidden()->assertExactJson(['message' => 'This account is not activated yet.', 'code' => 'not_activated', 'email' => $email]);
    }

    private function assertWrongPassword(TestResponse $response): void
    {
        $response->assertUnauthorized()->assertExactJson(['message' => 'The password is incorrect.', 'code' => 'wrong_password']);
    }

    /** The only account, as it is stored. */
    private function accountRow(): array
    {
        return User::query()->sole()->getAttributes();
    }

    private function activate(string $token): TestResponse
    {
        return $this->postJson('/api/customers/activation', ['token' => $token]);
    }

    private function confirmEmail(string $token): TestResponse
    {
        return $this->postJson('/api/customers/email-confirmation', ['token' => $token]);
    }

    private function resetPassword(string $token, string $password = 'new-password'): TestResponse
    {
        return $this->postJson('/api/customers/password-reset', ['token' => $token, 'password' => $password, 'password_confirmation' => $password]);
    }
}
