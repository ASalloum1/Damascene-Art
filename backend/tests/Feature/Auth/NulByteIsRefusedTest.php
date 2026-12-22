<?php

namespace Tests\Feature\Auth;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * PHP refuses to hash a password with a NUL byte, and PostgreSQL text cannot hold one. Such a value
 * is an error on its field, not a failure of the server. Sign-up and the password link have the
 * same rule in CustomerRegisterTest and CustomerPasswordResetTest.
 */
class NulByteIsRefusedTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PERSON = [
        'first_name' => 'Huda', 'last_name' => 'Haddad', 'phone' => '0999111222', 'address' => 'Damascus', 'status' => 'active',
    ];

    private const ADDRESS = ['country' => 'SY', 'street' => 'Straight Street', 'city' => 'Damascus', 'zip_code' => '00963'];

    /** @param  Closure(self, User, string): TestResponse  $send  sends the form with this value in the field */
    #[DataProvider('passwordForms')]
    #[DataProvider('textFields')]
    public function test_the_form_refuses_a_nul_byte_and_takes_the_value_without_it(string $role, string $field, string $value, Closure $send): void
    {
        $user = $this->accountOf($role);
        $this->signInPortal($user);

        $send($this, $user, substr_replace($value, "\0", 4, 0))->assertUnprocessable()->assertJsonValidationErrors($field);
        $send($this, $user, $value)->assertSuccessful();
    }

    /** @return iterable<string, array{0: string, 1: string, 2: string, 3: Closure}> */
    public static function passwordForms(): iterable
    {
        $forms = [
            'an admin adds a user' => ['admin', fn (self $test, User $user, array $password) => $test->postJson('/api/admin/users', [...self::PERSON, 'email' => 'huda@example.com', 'role' => 'customers', ...$password])],
            'an admin sets the password of a user' => ['admin', fn (self $test, User $user, array $password) => $test->postJson("/api/admin/users/{$test->createCustomer(uniqid().'@example.com')[0]->id}/reset-password", $password)],
            'an admin adds a store manager' => ['admin', fn (self $test, User $user, array $password) => $test->postJson('/api/admin/store-managers', [...self::PERSON, 'email' => 'huda@example.com', ...$password])],
        ];
        foreach (['admin' => 'admin', 'store-manager' => 'store-manager', 'online-manager' => 'online-manager', 'customers' => 'customers'] as $role => $path) {
            $forms["the own password of {$role}"] = [$role, fn (self $test, User $user, array $password) => $test->putJson("/api/{$path}/profile/password", ['current_password' => 'password123', ...$password])];
        }
        foreach ($forms as $name => [$role, $send]) {
            yield $name => [$role, 'password', 'new-password', fn (self $test, User $user, string $password) => $send($test, $user, ['password' => $password, 'password_confirmation' => $password])];
        }
    }

    /** @return iterable<string, array{0: string, 1: string, 2: string, 3: Closure}> */
    public static function textFields(): iterable
    {
        foreach (['first_name' => 'Huda Haddad', 'last_name' => 'Haddad', 'phone' => '0999111222', 'address' => 'Damascus'] as $field => $value) {
            yield "the {$field} of a customer" => ['customers', $field, $value, fn (self $test, User $user, string $value) => $test->putJson('/api/customers/profile', [$field => $value])];
        }
        foreach (['street', 'city', 'zip_code'] as $field) {
            yield "the {$field} of a new address" => ['customers', $field, self::ADDRESS[$field], fn (self $test, User $user, string $value) => $test->postJson('/api/customers/addresses', [...self::ADDRESS, $field => $value])];
            yield "the {$field} of a saved address" => ['customers', $field, self::ADDRESS[$field], function (self $test, User $user, string $value) use ($field): TestResponse {
                $address = $user->customer->addresses()->firstOrCreate(self::ADDRESS);

                return $test->putJson("/api/customers/addresses/{$address->id}", [...self::ADDRESS, $field => $value]);
            }];
        }
        yield 'the email an admin gives a customer' => ['admin', 'email', 'huda@example.com', function (self $test, User $user, string $value): TestResponse {
            $customer = User::query()->firstWhere('type', 'customers') ?? $test->createCustomer()[0];

            return $test->putJson("/api/admin/users/{$customer->id}", ['email' => $value]);
        }];
    }

    private function accountOf(string $role): User
    {
        return match ($role) {
            'admin' => $this->createAdmin(),
            'customers' => $this->createCustomer()[0],
            'store-manager' => $this->createStoreManagerWithStore()[0],
            'online-manager' => $this->onlineManager(),
        };
    }

    private function onlineManager(): User
    {
        $user = User::factory()->create(['type' => 'online-manager', 'status' => 'active', 'password' => 'password123']);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $manager->id]);

        return $user;
    }
}
