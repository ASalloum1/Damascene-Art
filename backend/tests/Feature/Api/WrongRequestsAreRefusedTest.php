<?php

namespace Tests\Feature\Api;

use App\Http\Middleware\RefuseUnreadableRequest;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Router;
use PHPUnit\Framework\Attributes\DataProvider;
use ReflectionParameter;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** A request that is wrong is refused as one: a 500 is only for a server that broke. */
class WrongRequestsAreRefusedTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_every_route_refuses_what_it_cannot_read(): void
    {
        $router = $this->app->make(Router::class);
        foreach ($router->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/')) {
                continue;
            }
            $name = $route->methods()[0].' '.$route->uri();
            $this->assertContains(RefuseUnreadableRequest::class, $router->gatherRouteMiddleware($route), $name);
            // The check finds a number of the address by the name that the controller's method gives it.
            foreach ($route->signatureParameters() as $parameter) {
                if ($this->isNumber($parameter) && ! $parameter->isOptional()) {
                    $this->assertContains($parameter->getName(), $route->parameterNames(), $name);
                }
            }
        }
    }

    private function createOnlineManager(): User
    {
        $user = User::factory()->create(['type' => 'online-manager', 'password' => 'password123']);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $manager->id]);

        return $user;
    }

    private function isNumber(ReflectionParameter $parameter): bool
    {
        return ltrim((string) $parameter->getType(), '?') === 'int';
    }

    /** @return iterable<string, array{string, string, array<string, mixed>}> */
    public static function addressesOfNothing(): iterable
    {
        yield 'a word' => ['GET', '/api/admin/orders/abc', []];
        yield 'a word, with good fields' => ['POST', '/api/admin/users/abc/status', ['status' => 'active']];
        yield 'a word, with wrong fields' => ['POST', '/api/admin/users/abc/status', []];
        yield 'a number too long for one' => ['GET', '/api/admin/orders/99999999999999999999', []];
        yield 'too long, on a route that takes digits only' => ['GET', '/api/admin/products/99999999999999999999/images', []];
        yield 'a product that is not there' => ['PUT', '/api/admin/products/999999/online-visibility', ['visible' => true]];
        yield 'a request that is not there' => ['GET', '/api/admin/product-requests/restock/999999/comparison', []];
    }

    #[DataProvider('addressesOfNothing')]
    public function test_an_address_of_nothing_is_not_found(string $method, string $address, array $fields): void
    {
        $this->signInPortal($this->createAdmin());

        $this->json($method, $address, $fields)->assertNotFound()->assertExactJson(['message' => 'Resource not found.']);
    }

    public function test_managers_hear_that_a_record_is_not_there(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager)->postJson('/api/store-manager/order-fulfillment-tasks/999999/messages', ['body' => 'Hello'])->assertNotFound();

        $this->signInPortal($this->createOnlineManager())->getJson('/api/online-manager/orders/999999')->assertNotFound();
    }

    public function test_a_guest_still_hears_to_sign_in_first(): void
    {
        $this->withHeader('Origin', 'http://localhost')->getJson('/api/admin/orders/abc?search[]=x')->assertUnauthorized();
    }

    public function test_a_list_in_the_address_is_refused(): void
    {
        $this->getJson('/api/customers/search?q[]=box&sold_out=1')->assertUnprocessable()->assertExactJson([
            'message' => 'Validation failed.',
            'errors' => ['q' => ['The q field must be a string.']],
        ]);
        $this->getJson('/api/scene/marketing-requests/1/preview?expires=1&signature[]=x')->assertUnprocessable();
    }

    public function test_a_null_byte_in_the_address_is_refused(): void
    {
        $this->signInPortal($this->createAdmin());

        $this->getJson('/api/admin/reports/financial?from=2026%00-12-01')->assertUnprocessable()->assertExactJson([
            'message' => 'Validation failed.',
            'errors' => ['from' => ['The from field must not contain a null byte.']],
        ]);
    }
}
