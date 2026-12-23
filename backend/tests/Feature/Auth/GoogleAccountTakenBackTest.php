<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Services\backoffice\BackofficeService;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CustomerAccountSteps;
use Tests\Concerns\GoogleSignInSteps;
use Tests\TestCase;

/**
 * #389 (ADR 0057): somebody sat at the customer's open session, gave the account their own email and linked their own
 * Google account, which Google vouches for. Once the account is taken back, that link opens nothing any more.
 */
class GoogleAccountTakenBackTest extends TestCase
{
    use CustomerAccountSteps;
    use GoogleSignInSteps;
    use RefreshDatabase;

    private const OWNER = 'huda_haddad@gmail.com';

    private const INTRUDER = ['sub' => '666', 'email' => 'in_truder@gmail.com'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpGoogle();
    }

    /** @param  Closure(self, User): void  $takeBack */
    #[DataProvider('waysToTakeItBack')]
    public function test_the_intruders_google_account_does_not_open_it_any_more(Closure $takeBack): void
    {
        $account = $this->account(self::OWNER);
        $this->intruderMovesTheEmail($account);
        $this->intruderIsLetIn($account);

        $takeBack($this, $account);

        $this->assertSame(self::OWNER, $account->fresh()->email);
        $this->intruderIsAskedForThePassword();
    }

    /** @return iterable<string, array{0: Closure(self, User): void}> */
    public static function waysToTakeItBack(): iterable
    {
        yield 'an admin: the email, then a password' => [function (self $test, User $account): void {
            $test->admin()->updateUser($account->id, ['email' => self::OWNER]);
            $test->admin()->resetUserPassword($account->id, 'admins-password');
        }];
        yield 'an admin: a password, then the email, and the intruder was quick in between' => [function (self $test, User $account): void {
            $test->admin()->resetUserPassword($account->id, 'admins-password');
            $test->intruderIsLetIn($account);
            $test->admin()->updateUser($account->id, ['email' => self::OWNER]);
        }];
        yield 'an admin: only the email' => [function (self $test, User $account): void {
            $test->admin()->updateUser($account->id, ['email' => self::OWNER]);
        }];
        yield 'an admin: disabled, the email, enabled' => [function (self $test, User $account): void {
            $test->admin()->updateUserStatus($account->id, 'disabled');
            $test->admin()->updateUser($account->id, ['email' => self::OWNER]);
            $test->admin()->updateUserStatus($account->id, 'active');
        }];
        yield 'an admin the email, and the customer a password with the current one' => [function (self $test, User $account): void {
            $test->admin()->updateUser($account->id, ['email' => self::OWNER]);
            $test->fromAnotherBrowser(fn () => $test->customerChangesThePassword($account));
        }];
        yield 'the customer: a password with the current one, then the email, and the intruder was quick in between' => [function (self $test, User $account): void {
            $test->fromAnotherBrowser(fn () => $test->customerChangesThePassword($account));
            $test->intruderIsLetIn($account);
            $test->moveTheEmail($account, self::OWNER, 'new-password');
        }];
        // The intruder hid it: the owner only sees an email that asks to confirm their own address.
        yield 'the customer: a password from the inbox, after the intruder moved the email back' => [function (self $test, User $account): void {
            $test->moveTheEmail($account, self::OWNER);
            $test->fromAnotherBrowser(fn () => $test->passwordFromTheInbox(self::OWNER));
        }];
    }

    /** The first link comes after the new password, while the account still has the intruder's address. */
    public function test_a_link_made_before_the_email_is_back_does_not_outlive_it(): void
    {
        $account = $this->account(self::OWNER);
        $this->intruderMovesTheEmail($account);
        $this->fromAnotherBrowser(fn () => $this->customerChangesThePassword($account));
        $this->intruderIsLetIn($account);

        $this->moveTheEmail($account, self::OWNER, 'new-password');

        $this->intruderIsAskedForThePassword();
    }

    /** Google's answer was in before the account was taken back, and is used after it. */
    public function test_an_answer_from_before_does_not_open_it_either(): void
    {
        $account = $this->account(self::OWNER);
        $this->intruderMovesTheEmail($account);
        $this->intruderIsLetIn($account);

        $this->fromAnotherBrowser(function () use ($account): void {
            $answer = $this->chooseGoogleAccount($this->startGoogle(), self::INTRUDER);
            $this->postJson('/api/customers/google/verify', $answer)->assertOk();
            $this->admin()->updateUser($account->id, ['email' => self::OWNER]);
            $this->admin()->resetUserPassword($account->id, 'admins-password');

            $this->openWithGoogle($answer['state'])->assertConflict()->assertJsonPath('code', 'password_needed');
        });
    }

    /** The account came with the owner's own Google account, so the intruder first needs a password, from their own inbox. */
    public function test_the_link_that_moved_to_the_intruder_moves_back_with_the_new_password(): void
    {
        $account = null;
        $this->fromAnotherBrowser(function () use (&$account): void {
            $account = User::query()->find($this->signInWithGoogle()->assertOk()->json('data.user.id'));
            $this->putJson('/api/customers/profile', ['email' => self::INTRUDER['email']])->assertOk();
            $this->confirmEmail($this->linkSentTo(self::INTRUDER['email'], 'confirm-email'))->assertOk();
        });
        $this->fromAnotherBrowser(function () use ($account): void {
            $this->passwordFromTheInbox(self::INTRUDER['email']);
            $this->openWithGoogle($this->askedForPassword(self::INTRUDER), 'new-password')->assertOk()->assertJsonPath('data.user.id', $account->id);
        });

        $this->admin()->updateUser($account->id, ['email' => self::OWNER]);
        $this->admin()->resetUserPassword($account->id, 'admins-password');

        $this->intruderIsAskedForThePassword();
        $this->fromAnotherBrowser(fn () => $this->openWithGoogle($this->askedForPassword(['email' => self::OWNER]), 'admins-password')
            ->assertOk()->assertJsonPath('data.user.id', $account->id));
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.id', $account->id));
        $this->fromAnotherBrowser(fn () => $this->assertNotSame($account->id, $this->signInWithGoogle(self::INTRUDER)->assertOk()->json('data.user.id')));
    }

    /** A stranger gives their own account the address of somebody who opens the link in the email. */
    public function test_a_password_from_the_inbox_ends_the_link_of_whoever_made_the_account(): void
    {
        $this->signInWithGoogle(self::INTRUDER)->assertOk();
        $this->putJson('/api/customers/profile', ['email' => 'rana@example.com'])->assertOk();

        $this->fromAnotherBrowser(function (): void {
            $this->confirmEmail($this->linkSentTo('rana@example.com', 'confirm-email'))->assertOk();
            $this->passwordFromTheInbox('rana@example.com');
        });

        $this->intruderIsAskedForThePassword();
    }

    /** The same rescue where nobody used Google: what a link must not weaken. */
    public function test_without_a_link_the_intruder_is_out_as_well(): void
    {
        $account = $this->account(self::OWNER);
        $this->intruderMovesTheEmail($account);
        $this->admin()->updateUser($account->id, ['email' => self::OWNER]);
        $this->admin()->resetUserPassword($account->id, 'admins-password');

        $this->fromAnotherBrowser(fn () => $this->signIn(self::OWNER)->assertUnauthorized());
        $this->fromAnotherBrowser(fn () => $this->assertNotSame($account->id, $this->signInWithGoogle(self::INTRUDER)->assertOk()->json('data.user.id')));
    }

    // What the customer notices, when nobody else was in the account.

    /** Google's own word for the address of today is enough, as at the first sign-in. */
    public function test_a_customer_whose_address_google_vouches_for_is_never_asked(): void
    {
        $id = $this->signInWithGoogle()->assertOk()->json('data.user.id');
        $this->fromAnotherBrowser(fn () => $this->passwordFromTheInbox(self::OWNER));
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.id', $id));

        $this->admin()->updateUserStatus($id, 'disabled');
        $this->admin()->updateUserStatus($id, 'active');
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.id', $id));
    }

    public function test_after_a_new_password_an_account_with_another_address_asks_for_it_once(): void
    {
        $id = $this->signInWithGoogle()->assertOk()->json('data.user.id');
        $this->putJson('/api/customers/profile', ['email' => 'huda@example.com'])->assertOk();
        $this->confirmEmail($this->linkSentTo('huda@example.com', 'confirm-email'))->assertOk();
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.id', $id));
        $this->fromAnotherBrowser(fn () => $this->passwordFromTheInbox('huda@example.com'));

        $this->fromAnotherBrowser(fn () => $this->openWithGoogle($this->askedForPasswordOfALinkedAccount(), 'new-password')
            ->assertOk()->assertJsonPath('data.user.id', $id));
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.id', $id));
        $this->assertDatabaseCount('users', 1);
    }

    /** A link is enough to hear that the account is closed: without a password there is no other way to learn it. */
    #[TestWith([['status' => 'disabled'], 'account_disabled'])]
    #[TestWith([['role' => 'admin'], 'wrong_portal'])]
    public function test_a_linked_customer_hears_why_the_account_was_closed(array $change, string $code): void
    {
        $this->signInWithGoogle(self::YAHOO)->assertForbidden();
        $this->activate($this->linkSentTo('rana@example.com', 'activate'))->assertOk();
        $this->signInWithGoogle(self::YAHOO)->assertOk();

        $this->admin()->updateUser(User::query()->sole()->id, $change);

        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle(self::YAHOO)
            ->assertForbidden()->assertJsonPath('code', $code));
    }

    private function admin(): BackofficeService
    {
        return app(BackofficeService::class);
    }

    private function intruderMovesTheEmail(User $account): void
    {
        $this->moveTheEmail($account, self::INTRUDER['email']);
    }

    private function moveTheEmail(User $account, string $to, string $password = 'password123'): void
    {
        $this->fromAnotherBrowser(function () use ($account, $to, $password): void {
            $this->signInPortal($account->refresh(), $password);
            $this->putJson('/api/customers/profile', ['email' => $to])->assertOk();
            $this->confirmEmail($this->linkSentTo($to, 'confirm-email'))->assertOk();
        });
    }

    private function intruderIsLetIn(User $account): void
    {
        $this->fromAnotherBrowser(fn () => $this->signInWithGoogle(self::INTRUDER)->assertOk()->assertJsonPath('data.user.id', $account->id));
    }

    private function intruderIsAskedForThePassword(): void
    {
        $this->fromAnotherBrowser(function (): void {
            $state = $this->askedForPasswordOfALinkedAccount(self::INTRUDER);
            $this->assertWrongPassword($this->openWithGoogle($state, 'a-guess'));
            $this->getJson('/api/customers/me')->assertUnauthorized();
        });
    }

    /** The answer names no address: the account has another one by now, which an intruder must not learn here. */
    private function askedForPasswordOfALinkedAccount(array $claims = []): string
    {
        return $this->askedForPassword($claims, named: false);
    }

    private function customerChangesThePassword(User $account): void
    {
        $this->signInPortal($account->refresh());
        $this->putJson('/api/customers/profile/password', [
            'current_password' => 'password123', 'password' => 'new-password', 'password_confirmation' => 'new-password',
        ])->assertOk();
    }

    /** «نسيت كلمة المرور؟» */
    private function passwordFromTheInbox(string $address): void
    {
        $this->postJson('/api/customers/password-reset-link', ['email' => $address])->assertAccepted();
        $this->resetPassword($this->linkSentTo($address, 'reset-password'))->assertOk();
    }
}
