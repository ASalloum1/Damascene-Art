<?php

namespace Tests\Feature\Auth;

use App\Mail\EmailChangeMail;
use App\Models\Customer;
use App\Models\OneTimeLink;
use App\Models\SystemNotification;
use App\Models\User;
use App\Services\Auth\PasswordResetLink;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mime\Email;
use Tests\Concerns\CustomerAccountSteps;
use Tests\TestCase;

/**
 * A customer's email changes only from the link sent to the new address (#385, ADR 0055). The
 * emails are read from the in-memory mailer, after the queue ran them.
 */
class CustomerEmailChangeTest extends TestCase
{
    use CustomerAccountSteps;
    use RefreshDatabase;

    public function test_a_new_email_waits_for_confirmation_and_the_other_fields_are_saved_at_once(): void
    {
        $this->signInPortal($this->account('old@example.com'));

        $this->save(['first_name' => 'Huda', 'phone' => '0999111222', 'email' => ' New@Example.com '])->assertOk()
            ->assertJsonPath('data.profile.email', 'old@example.com')
            ->assertJsonPath('data.profile.pending_email', 'new@example.com')
            ->assertJsonPath('data.profile.first_name', 'Huda')
            ->assertJsonPath('data.profile.phone', '0999111222');

        $this->getJson('/api/customers/profile')->assertOk()
            ->assertJsonPath('data.profile.email', 'old@example.com')
            ->assertJsonPath('data.profile.pending_email', 'new@example.com');
        $this->assertCount(1, $this->emailsTo('new@example.com'));
        $this->assertCount(0, $this->emailsTo('old@example.com'));
    }

    /** Status, body and header names are compared with those of an address nobody uses. */
    #[DataProvider('usedAddresses')]
    public function test_an_address_of_another_account_gets_the_same_answer_and_no_email(array $account): void
    {
        $this->account('taken@example.com', $account);
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $free = $this->save(['email' => 'free@example.com'])->assertOk();

        $taken = $this->save(['email' => 'TAKEN@example.com'])->assertOk()->assertJsonPath('data.profile.pending_email', 'taken@example.com');

        $this->assertSame($free->getContent(), str_replace('taken@', 'free@', $taken->getContent()));
        $this->assertSame(array_keys($free->headers->all()), array_keys($taken->headers->all()));
        $this->getJson('/api/customers/profile')->assertJsonPath('data.profile.pending_email', 'taken@example.com');
        $this->assertCount(1, $this->emailsTo('free@example.com'));
        $this->assertCount(0, $this->emailsTo('taken@example.com'));
        $this->assertSame('old@example.com', $customer->fresh()->email);
    }

    /** @return iterable<string, array{0: array<string, mixed>}> */
    public static function usedAddresses(): iterable
    {
        yield 'customer' => [[]];
        yield 'customer stored with other letter case' => [['email' => 'Taken@Example.com']];
        yield 'disabled customer' => [['status' => 'disabled']];
        yield 'disabled customer not activated yet' => [['status' => 'disabled', 'activated_at' => null]];
        yield 'staff' => [['type' => 'admin']];
    }

    /** The work an address costs decides how long the answer takes. */
    #[DataProvider('usedAddresses')]
    #[DataProvider('addressesNobodyProved')]
    public function test_an_address_of_another_account_costs_the_same_work(array $account): void
    {
        // A second that passes between two saves adds a changed time to the first one only.
        $this->freezeTime();
        $this->account('taken@example.com', $account);
        $this->signInPortal($this->account('old@example.com'));
        $this->save(['email' => 'first@example.com'])->assertOk();
        Mail::fake();
        $work = [];
        foreach (['free@example.com', 'taken@example.com'] as $address) {
            $statements = [];
            DB::listen(function (QueryExecuted $query) use (&$statements): void {
                $statements[] = $query->sql;
            });
            $this->save(['email' => $address])->assertOk();
            $work[] = $statements;
            DB::getEventDispatcher()->forget(QueryExecuted::class);
        }

        $this->assertNotEmpty($work[0]);
        $this->assertSame($work[0], $work[1]);
        Mail::assertQueued(EmailChangeMail::class, fn (EmailChangeMail $mail): bool => $mail->hasTo('free@example.com'));
        Mail::assertQueued(EmailChangeMail::class, fn (EmailChangeMail $mail): bool => $mail->hasTo('taken@example.com'));
    }

    /** The form can send the email it shows, also while another one waits. */
    public function test_saving_the_current_email_neither_starts_nor_ends_a_change(): void
    {
        $this->signInPortal($this->account('Old@example.com'));

        $this->save(['first_name' => 'Huda', 'email' => ' old@EXAMPLE.com'])->assertOk()
            ->assertJsonPath('data.profile.email', 'Old@example.com')->assertJsonPath('data.profile.pending_email', null);
        $this->assertCount(0, $this->sentEmails());

        $this->save(['email' => 'new@example.com'])->assertOk();
        $token = $this->linkSentTo('new@example.com');
        foreach ([['first_name' => 'Rana', 'email' => 'Old@example.com'], ['first_name' => 'Rana']] as $data) {
            $this->save($data)->assertOk()->assertJsonPath('data.profile.pending_email', 'new@example.com');
        }
        $this->assertCount(1, $this->sentEmails());
        $this->confirm($token)->assertOk();
    }

    public function test_the_customer_signs_in_with_the_old_email_until_the_link_is_opened_and_with_the_new_one_after(): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com'])->assertOk();

        $this->visitSignedOut();
        $this->signIn('new@example.com')->assertUnauthorized();
        $this->signIn('old@example.com')->assertOk()->assertJsonPath('data.user.email', 'old@example.com');

        $this->visitSignedOut();
        $this->confirm($this->linkSentTo('new@example.com'))->assertOk()->assertExactJson(['data' => ['status' => 'confirmed']]);
        // The link opens no session.
        $this->getJson('/api/customers/me')->assertUnauthorized();
        $this->signIn('old@example.com')->assertUnauthorized();
        $this->signInPortal($customer->fresh())->getJson('/api/customers/profile')->assertOk()
            ->assertJsonPath('data.profile.email', 'new@example.com')->assertJsonPath('data.profile.pending_email', null);
        $this->assertSame($customer->id, User::query()->sole()->id);
    }

    public function test_another_request_replaces_the_link_and_opening_it_changes_nothing_by_itself(): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'mistyped@example.com']);
        $first = $this->linkSentTo('mistyped@example.com');
        $this->save(['email' => 'new@example.com'])->assertJsonPath('data.profile.pending_email', 'new@example.com');
        $second = $this->linkSentTo('new@example.com');
        // The same address again sends a new link too.
        $this->save(['email' => 'new@example.com']);
        $third = $this->linkSentTo('new@example.com');

        foreach ([$first, $second] as $replaced) {
            $this->confirm($replaced)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        }
        $this->get('/api/customers/email-confirmation?token='.$third)->assertStatus(405);
        $this->assertSame('old@example.com', $customer->fresh()->email);
        $this->confirm($third)->assertOk();
        $this->assertSame('new@example.com', $customer->fresh()->email);
    }

    public function test_after_24_hours_the_change_is_over_and_can_be_asked_for_again(): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com']);
        $expired = $this->linkSentTo('new@example.com');

        $this->travel(24)->hours();
        $this->signInPortal($customer);
        $this->confirm($expired)->assertStatus(410)->assertJsonPath('code', 'link_expired');
        $this->assertSame('old@example.com', $customer->fresh()->email);
        $this->getJson('/api/customers/profile')->assertJsonPath('data.profile.pending_email', null);

        $this->save(['email' => 'new@example.com'])->assertJsonPath('data.profile.pending_email', 'new@example.com');
        $this->travel(23)->hours();
        $this->signInPortal($customer);
        $this->confirm($this->linkSentTo('new@example.com'))->assertOk();
        $this->assertSame('new@example.com', $customer->fresh()->email);
    }

    public function test_opening_a_used_link_says_that_the_email_is_confirmed_while_the_account_has_it(): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com']);
        $token = $this->linkSentTo('new@example.com');
        $this->confirm($token)->assertOk();

        $this->travel(25)->hours();
        $this->visitSignedOut();
        $this->confirm($token)->assertOk()->assertExactJson(['data' => ['status' => 'already_confirmed']]);

        $customer->fresh()->forceFill(['email' => 'third@example.com'])->save();
        $this->confirm($token)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->assertSame('third@example.com', $customer->fresh()->email);
    }

    #[DataProvider('unknownTokens')]
    public function test_a_token_that_no_link_has_is_refused(mixed $token): void
    {
        $this->bootstrapCustomerCsrf();

        $this->confirm($token)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
    }

    /** @return iterable<string, array{0: mixed}> */
    public static function unknownTokens(): iterable
    {
        yield 'unknown' => [str_repeat('a', 64)];
        yield 'missing' => [null];
        yield 'not text' => [['a']];
    }

    public function test_an_activation_link_confirms_no_email_and_a_disabled_account_keeps_its_own(): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->confirm(OneTimeLink::issue($customer, OneTimeLink::ACTIVATION, 'new@example.com'))->assertStatus(410);
        $this->save(['email' => 'new@example.com']);
        $token = $this->linkSentTo('new@example.com');

        $this->postJson('/api/customers/activation', ['token' => $token])->assertStatus(410);
        $customer->forceFill(['status' => 'disabled'])->save();
        $this->visitSignedOut();
        $this->confirm($token)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->assertSame('old@example.com', $customer->fresh()->email);
    }

    #[DataProvider('usedAddresses')]
    public function test_an_address_taken_meanwhile_is_refused_when_the_link_is_opened(array $account): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'taken@example.com']);
        $token = $this->linkSentTo('taken@example.com');
        $other = $this->account('taken@example.com', $account);

        $this->confirm($token)->assertStatus(409)
            ->assertExactJson(['message' => 'Another account uses this email.', 'code' => 'email_taken']);

        $this->assertSame('old@example.com', $customer->fresh()->email);
        // The account page does not tell it. The link was not used up, and works once the address is free.
        $this->getJson('/api/customers/profile')->assertJsonPath('data.profile.pending_email', 'taken@example.com');
        $other->forceFill(['email' => 'moved@example.com'])->save();
        $this->confirm($token)->assertOk();
        $this->assertSame('taken@example.com', $customer->fresh()->email);
    }

    /** A stranger's sign-up holds an address only until its owner proves it, here or by activation. */
    #[DataProvider('addressesNobodyProved')]
    public function test_a_proven_address_wins_over_an_account_that_nobody_activated(array $account): void
    {
        $stranger = $this->account('new@example.com', $account);
        $activation = OneTimeLink::issue($stranger, OneTimeLink::ACTIVATION, $stranger->email);
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com'])->assertOk()->assertJsonPath('data.profile.pending_email', 'new@example.com');
        $this->assertNotNull($stranger->fresh());

        $this->confirm($this->linkSentTo('new@example.com'))->assertOk()->assertJsonPath('data.status', 'confirmed');

        $this->assertSame('new@example.com', $customer->fresh()->email);
        $this->assertSame([$customer->id], User::query()->pluck('id')->all());
        $this->assertSame([$customer->id], Customer::query()->pluck('user_id')->all());
        $this->postJson('/api/customers/activation', ['token' => $activation])->assertStatus(410)->assertJsonPath('code', 'link_invalid');
    }

    /** @return iterable<string, array{0: array<string, mixed>}> */
    public static function addressesNobodyProved(): iterable
    {
        yield 'customer not activated yet' => [['activated_at' => null]];
        yield 'customer not activated yet, stored with other letter case' => [['activated_at' => null, 'email' => 'New@Example.com']];
    }

    public function test_an_expired_link_removes_no_account_that_nobody_activated(): void
    {
        $this->signInPortal($this->account('old@example.com'));
        $this->save(['email' => 'new@example.com']);
        $token = $this->linkSentTo('new@example.com');
        $stranger = $this->account('new@example.com', ['activated_at' => null]);
        $this->travel(24)->hours();
        $this->visitSignedOut();

        $this->confirm($token)->assertStatus(410)->assertJsonPath('code', 'link_expired');
        $this->assertNotNull($stranger->fresh());
    }

    /** It never had a session, so nothing should. If something does, nothing is lost. */
    #[DataProvider('referencesToAnAccount')]
    public function test_an_account_that_anything_refers_to_keeps_its_address(\Closure $refer): void
    {
        $stranger = $this->account('new@example.com', ['activated_at' => null]);
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com']);
        $token = $this->linkSentTo('new@example.com');
        $refer($stranger);

        $this->confirm($token)->assertStatus(409)->assertJsonPath('code', 'email_taken');
        $this->assertNotNull($stranger->fresh());
        $this->assertSame('old@example.com', $customer->fresh()->email);
        $this->save(['email' => 'new@example.com'])->assertOk();
        $this->assertCount(1, $this->emailsTo('new@example.com'));
    }

    /** @return iterable<string, array{0: \Closure}> */
    public static function referencesToAnAccount(): iterable
    {
        yield 'to the customer' => [fn (User $user) => $user->customer->addresses()->create(['country' => 'Syria', 'city' => 'Damascus', 'street' => 'Midan', 'zip_code' => '0000'])];
        yield 'to the user' => [fn (User $user) => SystemNotification::query()->create(['audience' => 'user', 'user_id' => $user->id, 'type' => 'info', 'title' => 'Offer', 'description' => 'Offer'])];
    }

    public function test_an_address_taken_at_the_same_moment_is_refused_too(): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com']);
        $token = $this->linkSentTo('new@example.com');
        // Another request stores the address between this one's look-up and its update.
        $raced = false;
        DB::listen(function (QueryExecuted $query) use (&$raced): void {
            if (! $raced && str_contains($query->sql, 'LOWER(email)')) {
                $raced = true;
                $this->account('new@example.com');
            }
        });

        $this->confirm($token)->assertStatus(409)->assertJsonPath('code', 'email_taken');

        $this->assertTrue($raced);
        $this->assertSame('old@example.com', $customer->fresh()->email);
        $this->getJson('/api/customers/profile')->assertJsonPath('data.profile.pending_email', 'new@example.com');
    }

    public function test_the_link_works_in_the_accounts_own_session_and_changes_nothing_in_another_customers(): void
    {
        $customer = $this->account('old@example.com');
        $other = $this->account('other@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com']);
        $token = $this->linkSentTo('new@example.com');

        $this->signInPortal($other);
        $this->confirm($token)->assertStatus(409)
            ->assertExactJson(['message' => 'This link belongs to another account.', 'code' => 'other_account']);
        $this->assertSame(['old@example.com', 'other@example.com'], [$customer->fresh()->email, $other->fresh()->email]);

        $this->signInPortal($customer);
        $this->confirm($token)->assertOk();
        $this->getJson('/api/customers/me')->assertOk()->assertJsonPath('data.user.email', 'new@example.com');
    }

    public function test_the_customer_can_cancel_a_change_that_waits(): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'stranger@example.com']);
        $token = $this->linkSentTo('stranger@example.com');

        $this->deleteJson('/api/customers/profile/pending-email')->assertOk()
            ->assertJsonPath('data.profile.email', 'old@example.com')->assertJsonPath('data.profile.pending_email', null);

        $this->confirm($token)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->assertSame('old@example.com', $customer->fresh()->email);
        $this->deleteJson('/api/customers/profile/pending-email')->assertOk();
    }

    public function test_an_admin_changes_the_address_at_once_and_ends_a_change_that_waits(): void
    {
        $admin = $this->account('admin@example.com', ['type' => 'admin']);
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com']);
        $token = $this->linkSentTo('new@example.com');

        // The admin's form sends the address it shows with every other change.
        $this->signInPortal($admin);
        $this->putJson('/api/admin/users/'.$customer->id, ['first_name' => 'Huda', 'email' => 'old@example.com'])->assertOk();
        $this->signInPortal($customer);
        $this->getJson('/api/customers/profile')->assertJsonPath('data.profile.pending_email', 'new@example.com');

        $this->signInPortal($admin);
        $this->putJson('/api/admin/users/'.$customer->id, ['email' => 'fixed@example.com'])->assertOk()
            ->assertJsonPath('data.user.email', 'fixed@example.com');
        $this->signInPortal($customer->fresh());
        $this->getJson('/api/customers/profile')
            ->assertJsonPath('data.profile.email', 'fixed@example.com')->assertJsonPath('data.profile.pending_email', null);
        $this->confirm($token)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->assertSame('fixed@example.com', $customer->fresh()->email);
    }

    #[DataProvider('waysToAnotherAddress')]
    public function test_links_sent_to_the_old_address_stop_working(bool $byAdmin): void
    {
        $customer = $this->account('old@example.com');
        $reset = self::passwordLink($customer);
        $activation = OneTimeLink::issue($customer, OneTimeLink::ACTIVATION, 'old@example.com');

        if ($byAdmin) {
            $this->signInPortal($this->account('admin@example.com', ['type' => 'admin']));
            $this->putJson('/api/admin/users/'.$customer->id, ['email' => 'new@example.com'])->assertOk();
            $this->visitSignedOut();
        } else {
            $this->signInPortal($customer);
            $this->save(['email' => 'new@example.com']);
            $this->confirm($this->linkSentTo('new@example.com'))->assertOk();
        }

        $this->postJson('/api/customers/activation', ['token' => $activation])->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->resetPassword($reset)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        // Also when the account has the old address again.
        $customer->fresh()->forceFill(['email' => 'old@example.com'])->save();
        $this->resetPassword($reset)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
    }

    /** @return iterable<string, array{0: bool}> */
    public static function waysToAnotherAddress(): iterable
    {
        yield 'the customer confirms it' => [false];
        yield 'an admin sets it' => [true];
    }

    /** Whoever used an open session to ask for the change must not get the account through it later. */
    #[DataProvider('waysToEndEverySession')]
    public function test_ending_every_session_also_ends_a_change_that_waits(\Closure $end, string $password): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'stranger@example.com'])->assertOk();
        $link = $this->linkSentTo('stranger@example.com');

        $end($this, $customer);

        $this->visitSignedOut();
        $this->confirm($link)->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->signInPortal($customer, $password);
        $this->getJson('/api/customers/profile')->assertOk()
            ->assertJsonPath('data.profile.email', 'old@example.com')
            ->assertJsonPath('data.profile.pending_email', null);
    }

    /** A link left open on another computer must not win over a password chosen later. */
    #[DataProvider('waysToEndEverySession')]
    public function test_ending_every_session_also_ends_a_password_link_sent_before(\Closure $end, string $password): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $link = self::passwordLink($customer);

        $end($this, $customer);

        $this->visitSignedOut();
        $this->postJson('/api/customers/password-reset', [
            'token' => $link, 'password' => 'stranger-password', 'password_confirmation' => 'stranger-password',
        ])->assertStatus(410)->assertJsonPath('code', 'link_invalid');
        $this->signInPortal($customer, $password);
    }

    /** @return iterable<string, array{0: \Closure, 1: string}> */
    public static function waysToEndEverySession(): iterable
    {
        yield 'the customer changes the password' => [
            fn (self $test) => $test->putJson('/api/customers/profile/password', [
                'current_password' => 'password123', 'password' => 'new-password123', 'password_confirmation' => 'new-password123',
            ])->assertOk(),
            'new-password123',
        ];
        yield 'the customer chooses a password through an emailed link' => [
            fn (self $test, User $customer) => $test->resetPassword(self::passwordLink($customer))->assertOk(),
            'new-password123',
        ];
        yield 'an admin sets another password' => [
            fn (self $test, User $customer) => $test->asAdmin("/api/admin/users/{$customer->id}/reset-password", [
                'password' => 'new-password123', 'password_confirmation' => 'new-password123',
            ]),
            'new-password123',
        ];
        yield 'an admin disables the account and opens it again' => [
            function (self $test, User $customer): void {
                $test->asAdmin("/api/admin/users/{$customer->id}/status", ['status' => 'disabled']);
                $test->postJson("/api/admin/users/{$customer->id}/status", ['status' => 'active'])->assertOk();
            },
            'password123',
        ];
        yield 'an admin makes the account staff and a customer again' => [
            function (self $test, User $customer): void {
                $test->signInPortal($test->account('admin@example.com', ['type' => 'admin']));
                foreach (['admin', 'customers'] as $role) {
                    $test->putJson("/api/admin/users/{$customer->id}", ['role' => $role])->assertOk();
                }
            },
            'password123',
        ];
    }

    public function test_a_confirmed_link_still_says_so_after_a_new_password(): void
    {
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com'])->assertOk();
        $link = $this->linkSentTo('new@example.com');
        $this->confirm($link)->assertOk();

        $this->asAdmin("/api/admin/users/{$customer->id}/reset-password", ['password' => 'new-password123', 'password_confirmation' => 'new-password123']);

        $this->visitSignedOut();
        $this->confirm($link)->assertOk()->assertJsonPath('data.status', 'already_confirmed');
    }

    public function test_a_new_password_leaves_the_activation_link_of_a_waiting_account(): void
    {
        $customer = $this->account('new@example.com', ['activated_at' => null]);
        $link = OneTimeLink::issue($customer, OneTimeLink::ACTIVATION, 'new@example.com');

        $this->asAdmin("/api/admin/users/{$customer->id}/reset-password", ['password' => 'new-password123', 'password_confirmation' => 'new-password123']);

        $this->visitSignedOut();
        $this->postJson('/api/customers/activation', ['token' => $link])->assertOk();
        $this->signInPortal($customer, 'new-password123');
    }

    public function test_past_the_limit_for_one_address_the_answer_stays_and_no_email_goes_out(): void
    {
        config(['auth.account_emails_per_address' => 1]);
        $this->signInPortal($this->account('first@example.com'));
        $this->save(['email' => 'new@example.com'])->assertOk();
        $firstLink = $this->linkSentTo('new@example.com');

        // The count is of the address, whoever asks and in whatever letter case.
        $this->signInPortal($this->account('second@example.com'));
        $sent = $this->save(['email' => 'other@example.com'])->assertOk();
        $limited = $this->save(['email' => 'NEW@example.com'])->assertOk()->assertJsonPath('data.profile.pending_email', 'new@example.com');
        $this->assertSame($sent->getContent(), str_replace('new@', 'other@', $limited->getContent()));
        $this->assertSame(array_keys($sent->headers->all()), array_keys($limited->headers->all()));
        $this->assertCount(1, $this->emailsTo('new@example.com'));
        // The link that went out for the other account still works.
        $this->visitSignedOut();
        $this->confirm($firstLink)->assertOk();
    }

    public function test_past_the_limit_for_one_address_the_link_it_already_has_still_works(): void
    {
        config(['auth.account_emails_per_address' => 1]);
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com'])->assertOk();

        $this->save(['email' => 'new@example.com'])->assertOk()->assertJsonPath('data.profile.pending_email', 'new@example.com');

        $this->assertCount(1, $this->emailsTo('new@example.com'));
        $this->confirm($this->linkSentTo('new@example.com'))->assertOk();
        $this->assertSame('new@example.com', $customer->fresh()->email);
    }

    public function test_one_account_can_ask_only_so_often_and_other_changes_do_not_count(): void
    {
        config(['auth.email_changes_per_account' => 2]);
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'one@example.com'])->assertOk();
        foreach (range(1, 3) as $i) {
            $this->save(['first_name' => "Huda {$i}", 'email' => 'old@example.com'])->assertOk();
            $this->save(['first_name' => "Huda {$i}"])->assertOk();
        }
        $this->save(['email' => 'two@example.com'])->assertOk();

        $this->save(['first_name' => 'Not saved', 'email' => 'three@example.com'])->assertStatus(429)->assertHeader('Retry-After')
            ->assertExactJson(['error_code' => 'rate_limited', 'message' => 'Too many requests for an email. Try again later.']);

        $this->getJson('/api/customers/profile')->assertJsonPath('data.profile.pending_email', 'two@example.com')
            ->assertJsonPath('data.profile.first_name', 'Huda 3');
        $this->save(['first_name' => 'Saved'])->assertOk();
        $this->signInPortal($this->account('other@example.com'));
        $this->save(['email' => 'three@example.com'])->assertOk();
        $this->travel(61)->minutes();
        $this->signInPortal($customer);
        $this->save(['email' => 'three@example.com'])->assertOk();
    }

    public function test_one_device_can_ask_only_so_often_for_all_its_accounts(): void
    {
        config(['auth.account_email_requests_per_minute' => 1]);
        foreach ([['one', 200], ['two', 429]] as [$name, $status]) {
            $this->signInPortal($this->account("{$name}@example.com"));
            $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.1']);
            $this->save(['email' => "new.{$name}@example.com"])->assertStatus($status);
        }
        $this->save(['first_name' => 'Huda', 'email' => 'two@example.com'])->assertOk();
    }

    public function test_one_device_can_try_links_only_so_often(): void
    {
        config(['auth.account_link_requests_per_minute' => 1]);
        $this->visitSignedOut();

        $this->confirm('unknown')->assertStatus(410);
        $this->confirm('unknown')->assertStatus(429)->assertJsonPath('error_code', 'rate_limited');
    }

    public function test_the_email_follows_the_language_of_the_site_and_shows_nothing_about_the_account(): void
    {
        $this->signInPortal($this->account('old@example.com', ['first_name' => 'Huda']));

        $this->save(['email' => 'one@example.com'], 'en');
        $english = $this->emailsTo('one@example.com')->sole();
        $this->assertSame('Confirm your new Damascene Art email', $english->getSubject());
        $this->assertStringContainsString('dir="ltr"', $english->getHtmlBody());
        $this->assertStringContainsString('24 hours', $english->getHtmlBody());
        $this->assertStringContainsString('href="'.config('app.storefront_url').'/confirm-email#', $english->getHtmlBody());
        // A mistyped address can belong to anyone.
        $this->assertStringNotContainsString('Huda', $english->getHtmlBody());
        $this->assertStringNotContainsString('old@example.com', $english->getHtmlBody());

        $this->save(['email' => 'two@example.com'], 'ar');
        $arabic = $this->emailsTo('two@example.com')->sole();
        $this->assertSame('أكّد بريدك الجديد في الفن الدمشقي', $arabic->getSubject());
        $this->assertStringContainsString('dir="rtl"', $arabic->getHtmlBody());
    }

    /** Sending can be down for hours. */
    #[DataProvider('changesBeforeSending')]
    public function test_an_email_that_waited_to_be_sent_is_dropped_when_it_no_longer_applies(\Closure $change, int $emails): void
    {
        config(['queue.default' => 'database']);
        $customer = $this->account('old@example.com');
        $this->signInPortal($customer);
        $this->save(['email' => 'new@example.com'])->assertOk();
        $this->assertCount(0, $this->sentEmails());

        $change($this, $customer);
        // The whole suite runs in one process, which is past the worker's default memory limit by now.
        $this->artisan('queue:work', ['--stop-when-empty' => true, '--sleep' => 0, '--memory' => 4096])->assertSuccessful();

        $this->assertCount($emails, $this->emailsTo('new@example.com'));
        $this->assertDatabaseCount('failed_jobs', 0);
    }

    /** @return iterable<string, array{0: \Closure, 1: int}> */
    public static function changesBeforeSending(): iterable
    {
        yield 'nothing changed' => [fn () => null, 1];
        yield 'cancelled' => [fn (self $test) => $test->deleteJson('/api/customers/profile/pending-email')->assertOk(), 0];
        yield 'someone else got the address' => [fn (self $test) => $test->account('new@example.com'), 0];
        yield 'the 24 hours are over' => [fn (self $test) => $test->travel(24)->hours(), 0];
    }

    /** What the page behind an emailed password link sends (#384). */
    private static function passwordLink(User $customer): string
    {
        return (new PasswordResetLink($customer->id, Password::createToken($customer)))->sealed();
    }

    private function resetPassword(string $link): TestResponse
    {
        return $this->postJson('/api/customers/password-reset', [
            'token' => $link, 'password' => 'new-password123', 'password_confirmation' => 'new-password123',
        ]);
    }

    private function save(array $data, string $language = 'ar'): TestResponse
    {
        return $this->putJson('/api/customers/profile', $data, ['Accept-Language' => $language]);
    }

    /** A browser that is not signed in, such as the one an email program opens. */
    private function visitSignedOut(): void
    {
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        auth()->forgetGuards();
        $this->withoutHeader('X-XSRF-TOKEN');
        $this->bootstrapCustomerCsrf();
    }

    private function asAdmin(string $path, array $data): void
    {
        $this->signInPortal($this->account('admin@example.com', ['type' => 'admin']));
        $this->postJson($path, $data)->assertOk();
    }

    private function confirm(mixed $token): TestResponse
    {
        return $this->postJson('/api/customers/email-confirmation', ['token' => $token]);
    }

    /** @return Collection<int, Email> */
    private function sentEmails(): Collection
    {
        return Mail::mailer()->getSymfonyTransport()->messages()->map(fn ($sent) => $sent->getOriginalMessage());
    }

    /** The one-time token in the latest email to a new address. It is behind the #, which no server sees. */
    private function linkSentTo(string $address): string
    {
        $email = $this->emailsTo($address)->last();
        $this->assertNotNull($email, "no email to {$address}");
        $this->assertSame(1, preg_match('~/confirm-email#([A-Za-z0-9]{64})"~', $email->getHtmlBody(), $link), 'no confirmation link in the email');

        return $link[1];
    }
}
