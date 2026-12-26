<?php

namespace Tests\Feature\ApiDocs;

use App\ApiDocs\ApiReference;
use App\ApiDocs\Schemas;
use App\Models\Coupon;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Testing\TestResponse;
use stdClass;
use Tests\Concerns\CreatesPortalFixtures;

/**
 * Walks one order, one sale and their returns through the main routes and holds the reference to what
 * the server really answers.
 */
class MainRoutesTest extends ApiReferenceTestCase
{
    use CreatesPortalFixtures;

    private const EXAMPLES = 'app/ApiDocs/main-route-examples.json';

    private const TAB = '6f1c2a7e-3b52-4b0e-9a55-0c9d2f4e8a11';

    /** @var array<string, array{fields: array<string, mixed>, status: int, answer: mixed}> what each main route got and answered */
    private array $calls = [];

    public function test_the_main_routes_answer_field_by_field_as_the_page_says(): void
    {
        $this->walk();

        $this->assertSame([], array_diff(array_keys(ApiReference::mainRoutes()), array_keys($this->calls)), 'Walk through these routes too.');
        $problems = [];
        foreach ($this->calls as $route => $call) {
            $answers = $this->operation(str_replace(' ', ' /', $route))['responses'];
            $this->assertArrayHasKey($call['status'], $answers, $route);
            $this->assertStringNotContainsString('Not described yet', $this->operation(str_replace(' ', ' /', $route))['description'], $route);
            $problems[$route] = $this->problems($call['answer'], $answers[$call['status']]['content']['application/json']['schema']);
        }
        $this->assertSame([], array_filter($problems));
    }

    public function test_the_examples_look_like_the_real_answers(): void
    {
        $this->walk();
        $calls = array_map(fn (array $call): array => array_filter(['fields' => $call['fields']]) + ['status' => $call['status'], 'answer' => $this->withoutTokens($call['answer'])], $this->calls);
        if (getenv('WRITE_API_EXAMPLES')) {
            file_put_contents(base_path(self::EXAMPLES), json_encode($calls, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION)."\n");
            $this->markTestSkipped('The examples are written. Run the test again without WRITE_API_EXAMPLES.');
        }

        foreach ($calls as $route => $call) {
            $operation = $this->operation(str_replace(' ', ' /', $route));
            $example = $operation['responses'][$call['status']]['content']['application/json']['example'] ?? null;
            $this->assertSame($this->shape($call['answer']), $this->shape($example), "$route answers differently now. Write the examples again: WRITE_API_EXAMPLES=1 php artisan test tests/Feature/ApiDocs/MainRoutesTest.php");
            $this->assertStringStartsWith(ApiReference::mainRoutes()[$route], $operation['description']);
        }
    }

    /**
     * Where an answer is not what its schema says, has a field that the schema does not list, or a value
     * about which it says nothing.
     *
     * @param  array<string, mixed>  $schema
     * @return list<string>
     */
    private function problems(mixed $value, array $schema, string $path = 'answer'): array
    {
        $schema = $this->resolved($schema);
        if (isset($schema['anyOf'])) {
            $choices = array_map(fn (array|stdClass $choice): array => $this->problems($value, (array) $choice, $path), $schema['anyOf']);
            // An answer that is not of this kind at all is worse than one with an unknown value.
            $isAnother = fn (array $problems): int => count(preg_grep('/: is (missing|\w+, not)/', $problems));
            usort($choices, fn (array $one, array $other): int => [$isAnother($one), count($one)] <=> [$isAnother($other), count($other)]);

            return $choices[0];
        }
        $types = (array) ($schema['type'] ?? []);
        $fits = match (true) {
            $value === null => ['null'],
            $value instanceof stdClass => ['object'],
            is_array($value) => [array_is_list($value) ? 'array' : 'object'],
            is_int($value) => ['integer', 'number'],
            default => [['string' => 'string', 'double' => 'number', 'boolean' => 'boolean'][gettype($value)]],
        };
        if (! array_intersect($fits, $types)) {
            return [$types === [] ? "$path: the page does not say what it is" : "$path: is $fits[0], not ".implode(' or ', $types)];
        }
        if (! is_array($value)) {
            return [];
        }
        $problems = array_is_list($value) ? [] : array_map(fn (string $key): string => "$path.$key: is missing", array_values(array_diff($schema['required'] ?? [], array_keys($value))));
        foreach ($value as $key => $part) {
            $about = array_is_list($value) ? $schema['items'] ?? null : $schema['properties'][$key] ?? $schema['additionalProperties'] ?? null;
            array_push($problems, ...is_array($about) || $about instanceof stdClass ? $this->problems($part, (array) $about, "$path.$key") : ["$path.$key: is not on the page"]);
        }

        return $problems;
    }

    /** The keys of an answer and the kind of each value, so an example may differ in the values. */
    private function shape(mixed $value): mixed
    {
        return is_array($value) ? array_map($this->shape(...), $value) : (is_int($value) || is_float($value) ? 'number' : gettype($value));
    }

    private function withoutTokens(mixed $value): mixed
    {
        return is_array($value) ? array_map($this->withoutTokens(...), $value) : (is_string($value) && preg_match('/^[0-9a-f]{40,}$/', $value) ? 'a token of '.strlen($value).' characters' : $value);
    }

    private function walk(): void
    {
        $this->travelTo(CarbonImmutable::parse('2027-01-05 09:30:00 UTC'));
        [$customer] = $this->createCustomer();
        [$manager, , $branch] = $this->createStoreManagerWithStore(storeName: 'Bab Touma Branch');
        $onlineManager = $this->createOnlineManager();
        $admin = $this->createAdmin();
        $box = $this->createProduct($branch, 'صندوق صدف', oldPrice: 95, newPrice: 80, amount: 6, categoryName: 'صناديق');
        $box->forceFill(['name_en' => 'Mother-of-pearl box', 'details' => 'خشب جوز مطعّم بالصدف'])->save();
        Coupon::query()->create(['name' => 'Welcome', 'code' => 'WELCOME10', 'type' => 'percentage', 'value' => 10, 'is_active' => true]);

        $order = $this->customerOrders($customer, $box);
        $this->staffSendTheOrder($order, $manager, $onlineManager);
        $sale = $this->branchSells($manager, $box);
        $this->branchTakesBack($sale);
        $this->customerReturns($order, $customer, $manager);

        $this->signInPortal($admin);
        $this->callRoute('GET', 'api/admin/daily-log');
        $this->callRoute('GET', 'api/admin/treasury');
        $this->callRoute('GET', 'api/admin/reports/financial', query: ['from' => '2027-01-01', 'to' => '2027-01-05']);
    }

    private function customerOrders(User $customer, Product $box): int
    {
        $this->bootstrapCustomerCsrf();
        $this->callRoute('POST', 'api/customers/login', ['email' => $customer->email, 'password' => 'password123']);
        $this->signInPortal($customer);
        $this->callRoute('GET', 'api/customers/me');
        $this->callRoute('GET', 'api/customers/products');
        $this->callRoute('POST', 'api/customers/products/details', ['product_id' => $box->id]);
        $this->callRoute('POST', 'api/customers/product-carts', ['product_id' => $box->id, 'count' => 2]);
        $this->callRoute('POST', 'api/customers/carts/apply-coupon', ['code' => 'WELCOME10']);
        $this->callRoute('GET', 'api/customers/carts/in-progres');
        $address = $this->postJson('/api/customers/addresses', ['country' => 'SY', 'city' => 'Damascus', 'street' => 'Bab Touma Street', 'zip_code' => '0000'])->assertCreated()->json('data.address.id');
        $this->callRoute('POST', 'api/customers/checkout/quote', ['address_id' => $address, 'shipping_type' => 'standard']);
        $order = $this->callRoute('POST', 'api/customers/checkout', [
            'first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999000003', 'address_id' => $address,
            'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
        ])->json('data.order.id');
        $this->callRoute('GET', 'api/customers/orders/{cart}', address: "api/customers/orders/$order");

        return $order;
    }

    private function staffSendTheOrder(int $order, User $manager, User $onlineManager): void
    {
        $this->signInPortal($manager);
        $this->callRoute('POST', 'api/staff/login', ['email' => $manager->email, 'password' => 'password123']);
        $this->callRoute('GET', 'api/staff/me');
        $task = $this->callRoute('GET', 'api/store-manager/order-fulfillment-tasks')->json('data.tasks.0.id');
        $this->callRoute('POST', 'api/store-manager/order-fulfillment-tasks/{allocation}/handoff', address: "api/store-manager/order-fulfillment-tasks/$task/handoff");
        $this->signInPortal($onlineManager);
        $path = 'api/online-manager/orders/{order}';
        $this->callRoute('POST', "$path/allocations/{allocation}/receive", address: "api/online-manager/orders/$order/allocations/$task/receive");
        $this->callRoute('POST', "$path/ship", ['agreed_shipping_price' => 5], address: "api/online-manager/orders/$order/ship");
        $this->callRoute('POST', "$path/deliver", address: "api/online-manager/orders/$order/deliver");
    }

    /** @return array<string, mixed> */
    private function branchSells(User $manager, Product $box): array
    {
        $this->signInPortal($manager);
        $path = 'api/store-manager/pos/draft';
        $draft = ['tab_id' => self::TAB];
        $this->callRoute('POST', "$path/lease", $draft);
        $draft['revision'] = $this->callRoute('PUT', "$path/line", $draft + ['revision' => 0, 'product_id' => $box->id, 'quantity' => 2])->json('revision');
        $this->callRoute('POST', "$path/review", $draft);

        return $this->callRoute('POST', "$path/sale", $draft + [
            'confirmation_key' => '0d3f7f0e-5a86-4a53-8a0e-2a2f2b1f6c01', 'prices' => [['product_id' => $box->id, 'unit_price' => 75]],
        ])->json('sale');
    }

    /** @param  array<string, mixed>  $sale */
    private function branchTakesBack(array $sale): void
    {
        $line = $this->callRoute('GET', 'api/store-manager/pos/return-sales', query: ['invoice' => $sale['sale_number']])->json('data.items.0.id');
        $path = 'api/store-manager/pos/returns';
        $return = $this->callRoute('POST', $path, ['sale_id' => $sale['id'], 'items' => [
            ['sale_item_id' => $line, 'unit_ordinal' => 1, 'outcome' => 'sellable', 'amount' => '75.00'],
        ]])->json('data');
        $this->callRoute('POST', "$path/{id}/confirm", ['revision' => $return['revision']], address: "$path/{$return['id']}/confirm");
    }

    private function customerReturns(int $order, User $customer, User $manager): void
    {
        $line = $this->calls['POST api/customers/checkout']['answer']['data']['order']['product_carts'][0]['id'];
        $number = $this->calls['POST api/customers/checkout']['answer']['data']['order']['order_number'];
        $unit = ['product_cart_id' => $line, 'unit_ordinal' => 1, 'reason' => 'customer_preference'];
        $this->signInPortal($customer);
        $this->callRoute('POST', 'api/customers/orders/{cart}/return-requests', ['items' => [$unit]], address: "api/customers/orders/$order/return-requests");
        $this->signInPortal($manager);
        $path = 'api/store-manager/return-visits';
        $this->callRoute('GET', 'api/store-manager/return-orders', query: ['order_number' => $number]);
        $visit = $this->callRoute('POST', $path, ['order_number' => $number, 'items' => [
            $unit + ['decision' => 'accepted_sellable', 'refund_amount' => '70.00'],
        ]])->json('data.visit.id');
        $this->callRoute('POST', "$path/{visit}/confirm", address: "$path/$visit/confirm");
    }

    /**
     * Calls a main route and keeps its answer.
     *
     * @param  array<string, mixed>  $body
     * @param  array<string, mixed>  $query
     */
    private function callRoute(string $method, string $uri, array $body = [], array $query = [], ?string $address = null): TestResponse
    {
        $answer = $this->json($method, '/'.($address ?? $uri).($query ? '?'.http_build_query($query) : ''), $body);
        $this->assertTrue($answer->isSuccessful(), "$method $uri: {$answer->getStatusCode()} ".substr($answer->getContent(), 0, 400));
        $this->calls["$method $uri"] = ['fields' => $body, 'status' => $answer->getStatusCode(), 'answer' => Schemas::decoded($answer->getContent())];

        return $answer;
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'online@example.com', 'password' => 'password123',
            'type' => 'online-manager', 'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
