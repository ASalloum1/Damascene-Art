<?php

namespace Tests\Feature\Auth;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * Sign-in ignores letter case, so two accounts whose emails differ only in case would lock one of
 * them out. Every staff form that saves an email refuses the second one (#385).
 */
class EmailIsUniqueInAnyLetterCaseTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PERSON = [
        'first_name' => 'Huda', 'last_name' => 'Haddad', 'phone' => '0999111222', 'address' => 'Damascus',
        'status' => 'active', 'password' => 'password123', 'password_confirmation' => 'password123',
    ];

    /** @param  \Closure(self, User, string): TestResponse  $save  sends the form with this email */
    #[DataProvider('forms')]
    public function test_a_form_refuses_an_email_that_another_account_has(string $role, \Closure $save): void
    {
        $this->account('owner@example.com', 'customers');
        $staff = $this->account('Staff@example.com', $role);
        $this->signInPortal($staff);

        $same = $save($this, $staff, 'owner@example.com')->assertUnprocessable()->assertJsonValidationErrors('email');
        $otherCase = $save($this, $staff, 'Owner@Example.com')->assertUnprocessable();

        $this->assertSame('The email has already been taken.', $same->json('errors.email.0'));
        $this->assertSame($same->json(), $otherCase->json());
        $this->assertDatabaseCount('users', 2);
        $save($this, $staff, 'free@example.com')->assertSuccessful();
        $this->assertDatabaseHas('users', ['email' => 'free@example.com']);
    }

    /** @return iterable<string, array{0: string, 1: \Closure}> */
    public static function forms(): iterable
    {
        yield 'admin adds a user' => ['admin', fn (self $test, User $staff, string $email) => $test->postJson('/api/admin/users', [...self::PERSON, 'role' => 'customers', 'email' => $email])];
        yield 'admin edits a user' => ['admin', fn (self $test, User $staff, string $email) => $test->putJson('/api/admin/users/'.$staff->id, ['email' => $email])];
        yield 'admin adds a store manager' => ['admin', fn (self $test, User $staff, string $email) => $test->postJson('/api/admin/store-managers', [...self::PERSON, 'email' => $email])];
        yield 'admin profile' => ['admin', fn (self $test, User $staff, string $email) => $test->putJson('/api/admin/profile', ['email' => $email])];
        yield 'store manager profile' => ['store-manager', fn (self $test, User $staff, string $email) => $test->putJson('/api/store-manager/profile', ['email' => $email])];
        yield 'online manager profile' => ['online-manager', fn (self $test, User $staff, string $email) => $test->putJson('/api/online-manager/profile', ['email' => $email])];
    }

    #[DataProvider('ownForms')]
    public function test_an_account_can_save_its_own_email_in_another_letter_case(string $role, \Closure $save): void
    {
        $staff = $this->account('Staff@example.com', $role);
        $this->signInPortal($staff);

        $save($this, $staff, 'staff@example.com')->assertSuccessful();
        $this->assertSame('staff@example.com', $staff->fresh()->email);
    }

    /** @return iterable<string, array{0: string, 1: \Closure}> */
    public static function ownForms(): iterable
    {
        foreach (self::forms() as $name => $form) {
            if (! str_contains($name, 'adds')) {
                yield $name => $form;
            }
        }
    }

    private function account(string $email, string $role): User
    {
        return match ($role) {
            'admin' => $this->createAdmin($email),
            'customers' => $this->createCustomer($email)[0],
            'store-manager' => $this->createStoreManagerWithStore($email)[0],
            'online-manager' => $this->onlineManager($email),
        };
    }

    private function onlineManager(string $email): User
    {
        $user = User::factory()->create(['email' => $email, 'type' => 'online-manager', 'status' => 'active', 'password' => 'password123']);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $manager->id]);

        return $user;
    }
}
