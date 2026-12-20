<?php

namespace Tests\Feature\Api;

use App\Models\Address;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\customers\ProductCartService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Mockery;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class RequestFailureCompatibilityTest extends TestCase
{
    use BootsApplicationInEnvironment;
    use CreatesPortalFixtures;
    use RefreshDatabase;

    protected function applicationEnvironment(): string
    {
        return 'local';
    }

    public function test_store_resolution_still_precedes_validation_and_profile_still_needs_no_store(): void
    {
        $user = User::query()->create([
            'first_name' => 'Unassigned', 'last_name' => 'Manager', 'phone' => '0999000011',
            'email' => 'unassigned@example.com', 'password' => 'password123',
            'type' => 'store-manager', 'status' => 'active',
        ]);
        StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        $this->signInPortal($user);
        Log::spy();

        $this->getJson('/api/store-manager/dashboard')->assertForbidden()->assertExactJson([
            'message' => 'This store manager is not assigned to a store.',
        ]);
        $this->postJson('/api/store-manager/products', [])->assertMethodNotAllowed();
        $this->getJson('/api/store-manager/profile')->assertOk()->assertJsonPath('data.profile.email', $user->email);
        $this->putJson('/api/store-manager/profile/password', [])->assertStatus(422)->assertJsonValidationErrors(['current_password', 'password']);
        Log::shouldNotHaveReceived('error');
    }

    public function test_portal_missing_records_and_store_ownership_keep_their_public_responses(): void
    {
        [$customer] = $this->createCustomer();
        [$manager, , $store] = $this->createStoreManagerWithStore();
        [$otherManager] = $this->createStoreManagerWithStore('other@example.com', 'Other Store');
        $product = $this->createProduct($store);
        $admin = $this->createAdmin();
        Log::spy();

        $this->signInPortal($customer);
        $this->getJson('/api/customers/orders/999999')->assertNotFound()->assertExactJson([
            'message' => 'Order not found for your account.',
        ]);
        $this->signInPortal($admin);
        $this->getJson('/api/admin/users/999999')->assertNotFound()->assertExactJson([
            'message' => 'User not found.',
        ]);
        $this->signInPortal($otherManager);
        $this->getJson('/api/store-manager/products/'.$product->id)
            ->assertOk()
            ->assertJsonPath('data.product.id', $product->id)
            ->assertJsonPath('data.product.stock', 0);
        $this->signInPortal($manager);
        $this->getJson('/api/store-manager/products/'.$product->id)->assertOk();
        Log::shouldNotHaveReceived('error');
    }

    // #243: the register route's limiter answers its own public 429 body, never a logged failure.
    public function test_register_rate_limit_keeps_its_public_response(): void
    {
        config(['auth.customer_register_per_minute' => 1]);
        $this->bootstrapCustomerCsrf();
        Log::spy();

        $this->postJson('/api/customers/register', ['email' => 'not-an-email'])->assertStatus(422);
        $this->postJson('/api/customers/register', ['email' => 'not-an-email'])
            ->assertStatus(429)
            ->assertHeader('Retry-After')
            ->assertExactJson(['error_code' => 'rate_limited', 'message' => 'Too many registration attempts. Try again later.']);
        Log::shouldNotHaveReceived('error');
    }

    public static function failureSites(): iterable
    {
        $sites = json_decode(file_get_contents(__DIR__.'/../../Fixtures/request-failure-sites.json'), true, flags: JSON_THROW_ON_ERROR);
        foreach ($sites as $site) {
            yield $site['action'].' unexpected' => [$site, false];
            yield $site['action'].' HTTP' => [$site, true];
        }
    }

    #[DataProvider('failureSites')]
    public function test_real_routes_preserve_failure_responses(array $site, bool $http): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        [$managerUser, , $store] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();
        $product = $this->createProduct($store);
        $address = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria', 'street' => 'Test street', 'city' => 'Damascus', 'zip_code' => '12345',
        ]);
        $row = app(ProductCartService::class)->store($customer, $product->id, 1);
        $payload = [
            'first_name' => 'Test', 'last_name' => 'User', 'phone' => '0999000010',
            'email' => 'new@example.com', 'password' => 'password123', 'password_confirmation' => 'password123',
            'current_password' => 'password123', 'address' => 'Damascus', 'status' => 'active',
            'country' => 'Syria', 'street' => 'Test street', 'city' => 'Damascus', 'zip_code' => '12345',
            'address_id' => $address->id, 'product_id' => $product->id, 'category_id' => $product->category_id,
            'product_cart_id' => $row['product_cart']->id, 'count' => 1, 'code' => 'TEST',
            'subject' => 'Question', 'message' => 'REQUEST_SECRET_MARKER', 'category' => 'Decor',
            'pudget' => 100, 'description' => 'Custom piece', 'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
            'table_name' => 'addresses', 'columns' => [['name' => 'title', 'type' => 'string']],
            'data' => ['country' => 'Syria'],
        ];
        if ($site['method'] === 'createTable') {
            $payload['table_name'] = 'new_reports';
        }
        if (str_ends_with($site['uri'], 'special-orders')) {
            $payload = [...$payload, 'type' => 'custom', 'budget' => 100,
                'lines' => [['product_id' => null, 'quantity' => 1, 'description' => 'Custom piece']]];
        }

        if (str_contains($site['uri'], 'api/admin/')) {
            $this->signInPortal($admin);
        } elseif (str_contains($site['uri'], 'api/online-manager/')) {
            $managerUser->update(['type' => 'online-manager']);
            Store::query()->where('system_key', 'online-store')
                ->update(['store_manager_id' => $managerUser->storeManager->id]);
            $this->signInPortal($managerUser);
        } elseif (str_contains($site['uri'], 'api/store-manager/')) {
            $this->signInPortal($managerUser);
        } elseif ($site['uri'] === 'api/customers/register') {
            $this->bootstrapCustomerCsrf();
        } elseif ($site['uri'] !== 'api/customers/register') {
            $this->signInPortal($customerUser);
        }

        // Inject at the agreed service seam, after real routing, auth, binding and validation.
        $exception = $http
            ? new HttpException(409, 'Expected conflict.', null, ['X-Expected' => 'not-forwarded'])
            : new RuntimeException('EXCEPTION_SECRET_MARKER');
        $service = Mockery::mock($site['service']);
        if ($site['method'] === 'insertRow') {
            // The FormRequest also uses this module before entering the controller.
            $service->shouldReceive('isInsertTableAllowed')->with('addresses')->andReturn(true);
            $service->shouldReceive('allowedInsertColumns')->with('addresses')->andReturn(['country']);
        }
        $service->shouldReceive($site['method'])->once()->andThrow($exception);
        $this->app->instance($site['service'], $service);

        Log::spy();
        $uri = str_replace('{category}', (string) $product->category_id, $site['uri']);
        $uri = str_replace('{cart}', (string) $row['cart']->id, $uri);
        $uri = str_replace('{address}', (string) $address->id, $uri);
        $response = $this->json($site['verb'], '/'.$uri, $payload);
        if ($http && $site['translate']) {
            $response->assertStatus(409)->assertExactJson(['message' => 'Expected conflict.']);
            $response->assertHeaderMissing('X-Expected');
            Log::shouldNotHaveReceived('error');
        } else {
            $response->assertStatus(500)->assertExactJson(['message' => $site['fallback']]);
            Log::shouldHaveReceived('error')->with($site['label'], [
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ])->once();
            Log::shouldHaveReceived('error')->once();
        }
    }
}
