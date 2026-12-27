<?php

namespace Tests\Feature\System;

use App\Http\Middleware\BootstrapPortalSession;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\InStoreSale;
use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Models\User;
use App\Services\backoffice\PointOfSaleService;
use Closure;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\Events\TransactionCommitted;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\UsesSqliteFile;
use Tests\TestCase;

/** SQLite only: the staff's requests that write, on a real file, while somebody else writes (ADR 0054). */
class StaffWritesOnSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use UsesSqliteFile;

    /** Every request that can write, outside the customers' own, and that does not take the lock before it reads. */
    private const WITHOUT_THE_LOCK = [
        // Reads who may listen to a live channel. Its one write is the session's renewal, as for a page.
        'POST api/staff/broadcasting/auth',
        // Wait for the scene service, and commit their own changes: SceneOnSqliteTest.
        'POST api/staff/scene/marketing',
        'POST api/store-manager/product-requests/{productRequest}/scene',
        // Open and copy pictures, and commit in steps: writesInSteps() has them.
        'POST api/admin/product-requests/{productRequest}/review',
        'POST api/online-manager/product-requests/{productRequest}/review',
        'POST api/staff/scene/marketing/{draft}/save',
        // The paired phone has no session. Each of its changes begins with a write: tillWrites() has them.
        'POST api/pos/phone-pairings',
        'POST api/pos/phone/heartbeat',
        'DELETE api/pos/phone',
        'PUT api/pos/phone/coupon',
        'POST api/pos/phone/scans',
        // Public, without a session or a transaction.
        'POST api/chat',
        'POST api/visual-search',
        'POST api/visual-search/click',
    ];

    private const TAB = '14ce5794-26bc-431b-a1f2-c222e22260d7';

    /** A new route takes the lock by itself. One that cannot is named in BootstrapPortalSession and here, with its reason. */
    public function test_every_staff_request_that_can_write_takes_the_lock_before_it_reads(): void
    {
        $this->signInPortal($this->createAdmin());
        $first = null;
        DB::listen(function (QueryExecuted $query) use (&$first): void {
            $first ??= $query->sql;
        });
        $locked = $without = [];

        foreach (Route::getRoutes() as $route) {
            foreach (array_diff($route->methods(), ['GET', 'HEAD', 'OPTIONS']) as $method) {
                if (! str_starts_with($route->uri(), 'api/') || str_starts_with($route->uri(), 'api/customers/')) {
                    continue;
                }
                $first = null;
                if (Arr::first($route->gatherMiddleware(), fn (mixed $name): bool => in_array($name, ['portal-protected:staff', BootstrapPortalSession::class.':staff'], true))) {
                    $this->json($method, '/'.strtr($route->uri(), ['{audience}' => 'public', '{source}' => 'product', '{action}' => 'close'] + $this->ids($route->uri())));
                }
                str_starts_with((string) $first, 'update "sessions"') ? $locked[] = "$method {$route->uri()}" : $without[] = "$method {$route->uri()}";
            }
        }

        $this->assertEqualsCanonicalizing(self::WITHOUT_THE_LOCK, $without);
        $this->assertGreaterThan(150, count($locked));
    }

    /** @param  Closure(self): array{0?: array<string, mixed>, 1?: int|string}  $prepare  what the request sends, and the ID in its address */
    #[DataProvider('tillWrites')]
    #[DataProvider('otherWrites')]
    #[DataProvider('pages')]
    public function test_a_request_waits_out_somebody_else_who_is_writing(string $request, int $status, Closure $prepare): void
    {
        [$body, $id] = $prepare($this) + [[], ''];
        [$method, $path] = explode(' ', $request);
        $saved = [];
        DB::listen(function (QueryExecuted $query) use (&$saved): void {
            if (! preg_match('/^select|"sessions"/', $query->sql)) {
                $saved[] = $query->sql;
            }
        });
        $writer = $this->holdWriteLockFor(100);

        $this->json($method, '/api/'.str_replace('{id}', (string) $id, $path), $body)->assertStatus($status);

        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
        $this->assertNotSame([], $saved, 'It saved nothing, so this proves nothing.');
    }

    /**
     * The paired phone has no session, whose middleware says this for everybody else. It waits once and no longer: who the
     * phone belongs to is not written down on the way out, which would wait for the same writer again.
     *
     * @param  Closure(self): array{0?: array<string, mixed>, 1?: int|string}  $prepare
     */
    #[DataProvider('phoneWrites')]
    public function test_the_phone_is_told_to_try_again_when_the_wait_was_too_long(string $request, int $status, Closure $prepare): void
    {
        [$body] = $prepare($this) + [[]];
        [$method, $path] = explode(' ', $request);
        $reported = Log::spy();
        DB::statement('PRAGMA busy_timeout = 1000');
        $writer = $this->holdWriteLockFor(5000);

        $started = microtime(true);
        $answer = $this->json($method, '/api/'.$path, $body);
        $waited = microtime(true) - $started;
        $writer->stop(0);

        $answer->assertStatus(503)->assertHeader('Retry-After', '1')->assertExactJson(['message' => 'The store is busy. Try again shortly.']);
        $this->assertLessThan(2, $waited, 'It waited for the other writer twice.');
        $reported->shouldNotHaveReceived('error');
        $this->json($method, '/api/'.$path, $body)->assertStatus($status);
    }

    /** @return array<string, array{string, int, Closure}> */
    public static function phoneWrites(): array
    {
        return array_filter(self::tillWrites(), fn (string $request): bool => str_contains($request, ' pos/phone'), ARRAY_FILTER_USE_KEY);
    }

    /** These commit more than once, and somebody else can begin to write between two of their steps. */
    #[DataProvider('writesInSteps')]
    public function test_a_request_in_steps_waits_at_each_of_them(string $request, int $status, Closure $prepare): void
    {
        [$body, $id] = $prepare($this);
        [$method, $path] = explode(' ', $request);
        $writers = [];
        Event::listen(TransactionCommitted::class, function () use (&$writers): void {
            if (DB::transactionLevel() === 0) {
                $writers[] = $this->holdWriteLockFor(100);
            }
        });

        $this->json($method, '/api/'.str_replace('{id}', (string) $id, $path), $body)->assertStatus($status);

        $this->assertGreaterThan(1, count($writers));
        foreach ($writers as $writer) {
            $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
        }
    }

    /** @return array<string, array{string, int, Closure(self): array{0?: array<string, mixed>, 1?: int|string}}> */
    public static function tillWrites(): array
    {
        $draft = ['tab_id' => self::TAB, 'revision' => 1];
        $till = fn (array $body = [], array $steps = []): Closure => function (self $test) use ($body, $steps): array {
            $test->openInvoice();
            foreach ($steps as $step) {
                $test->postJson("/api/store-manager/pos/draft/{$step}", ['tab_id' => self::TAB, 'revision' => 1])->assertOk();
            }

            return [$body];
        };
        $return = fn (Closure $request): Closure => function (self $test) use ($request): array {
            $sold = $test->soldThree();
            $id = $test->postJson('/api/store-manager/pos/returns', $sold)->assertCreated()->json('data.id');

            return [$request($sold), $id];
        };
        $phone = fn (Closure $request): Closure => function (self $test) use ($request): array {
            $product = $test->openInvoice();

            return [$request($product, $test->pairPhone())];
        };

        return self::named([
            'POST store-manager/pos/draft/lease' => [200, $till(['tab_id' => self::TAB, 'realtime_ready' => true])],
            'DELETE store-manager/pos/draft/lease' => [204, $till(['tab_id' => self::TAB])],
            'PUT store-manager/pos/draft/line' => [200, function (self $test) use ($draft): array {
                return [$draft + ['product_id' => $test->openInvoice()->id, 'quantity' => 1]];
            }],
            'PUT store-manager/pos/draft/coupon' => [200, function (self $test) use ($draft): array {
                $test->openInvoice();
                Coupon::create(['name' => 'Offer', 'code' => 'SAVE20', 'type' => 'percentage', 'value' => 20, 'is_active' => true]);

                return [$draft + ['coupon_code' => 'SAVE20']];
            }],
            'POST store-manager/pos/draft/review' => [200, $till($draft)],
            'POST store-manager/pos/draft/edit' => [200, $till($draft, ['review'])],
            'POST store-manager/pos/draft/sale' => [201, $till($draft + ['confirmation_key' => (string) Str::uuid(), 'prices' => []], ['review'])],
            'POST store-manager/pos/draft/scans/{id}/ack' => [200, function (self $test): array {
                $product = $test->openInvoice();
                $manager = [$test->unencryptedCookies, $test->defaultHeaders];
                $test->pairPhone();
                $scan = $test->postJson('/api/pos/phone/scans', ['request_id' => (string) Str::uuid(), 'code' => $product->qr_code])->assertAccepted()->json('scan_id');
                [$test->unencryptedCookies, $test->defaultHeaders] = $manager;
                auth()->forgetGuards();

                return [['tab_id' => self::TAB], $scan];
            }],

            'POST store-manager/pos/returns' => [201, fn (self $test): array => [$test->soldThree()]],
            'PATCH store-manager/pos/returns/{id}' => [200, $return(fn (array $sold): array => $sold + ['revision' => 1])],
            'DELETE store-manager/pos/returns/{id}' => [200, $return(fn (): array => ['revision' => 1])],
            'POST store-manager/pos/returns/{id}/confirm' => [200, $return(fn (): array => ['revision' => 1])],

            'POST store-manager/pos/pairing-codes' => [201, $till()],
            'DELETE store-manager/pos/phones' => [204, $till()],
            'PATCH store-manager/pos/phones/{id}' => [200, fn (self $test): array => [['label' => 'Counter'], $test->phoneOfTheTill()]],
            'DELETE store-manager/pos/phones/{id}' => [204, fn (self $test): array => [[], $test->phoneOfTheTill()]],

            // The phone's own requests.
            'POST pos/phone-pairings' => [201, function (self $test): array {
                $test->openInvoice();

                return [['code' => $test->pairingCode(), 'label' => 'Phone']];
            }],
            'POST pos/phone/heartbeat' => [200, $phone(fn (): array => [])],
            'POST pos/phone/scans' => [202, $phone(fn (Product $product): array => ['request_id' => (string) Str::uuid(), 'code' => $product->qr_code])],
            'PUT pos/phone/coupon' => [200, $phone(function (): array {
                Coupon::create(['name' => 'Offer', 'code' => 'SAVE20', 'type' => 'percentage', 'value' => 20, 'is_active' => true]);

                return ['revision' => 1, 'generation' => 1, 'coupon_code' => 'SAVE20'];
            })],
            'DELETE pos/phone' => [204, $phone(fn (): array => [])],
        ]);
    }

    /** One of each role, beside the hand-over (OrderHandoverOnSqliteTest). @return array<string, array{string, int, Closure(self): array<int, mixed>}> */
    public static function otherWrites(): array
    {
        return self::named([
            'PUT admin/categories/{id}' => [200, function (self $test): array {
                $test->signInPortal($test->createAdmin());

                return [['name' => 'صناديق كبيرة'], Category::query()->create(['name' => 'صناديق'])->id];
            }],
            'POST admin/special-requests/{id}/reject' => [200, function (self $test): array {
                $request = SpecialOrder::query()->create(['customer_id' => $test->createCustomer()[1]->id, 'type' => 'custom', 'status' => 'new', 'description' => 'A box']);
                $test->signInPortal($test->createAdmin());

                return [['reason' => 'Not something we make'], $request->id];
            }],
            'POST online-manager/expenses' => [201, function (self $test): array {
                $test->signInPortal($test->onlineManager());

                return [['request_key' => (string) Str::uuid(), 'description' => 'Boxes', 'category' => 'supplies', 'amount' => 25]];
            }],
            'POST store-manager/treasury/counts' => [201, function (self $test): array {
                $test->signInPortal($test->createStoreManagerWithStore()[0]);

                return [['actual_amount' => '0.00', 'expected_balance' => '0.00']];
            }],
        ]);
    }

    /** @return array<string, array{string, int, Closure(self): array{array<string, mixed>, int|string}}> */
    public static function writesInSteps(): array
    {
        $addition = function (self $test): int {
            Storage::fake('public');
            Storage::fake('local');
            $test->signInPortal($test->createStoreManagerWithStore()[0]);

            return $test->post('/api/store-manager/product-requests', [
                'type' => 'addition', 'name' => 'Lantern', 'details' => 'Brass', 'price' => 200, 'quantity' => 4,
                'images' => [UploadedFile::fake()->image('lantern.png')],
            ], ['Accept' => 'application/json'])->assertCreated()->json('data.request.id');
        };

        return self::named([
            'POST admin/product-requests/{id}/review' => [200, function (self $test) use ($addition): array {
                $id = $addition($test);
                $test->signInPortal($test->createAdmin());

                return [['decision' => 'approve'], $id];
            }],
            'POST online-manager/product-requests/{id}/review' => [200, function (self $test) use ($addition): array {
                $id = $addition($test);
                $test->signInPortal($test->onlineManager());

                return [['decision' => 'approve'], $id];
            }],
            'POST staff/scene/marketing/{id}/save' => [200, function (self $test): array {
                Storage::fake('public');
                Storage::fake('local');
                Storage::disk('local')->put('scenes/marketing-drafts/scene.png', UploadedFile::fake()->image('scene.png')->getContent());
                $admin = $test->createAdmin();
                $scene = MarketingSceneDraft::query()->create([
                    'id' => (string) Str::uuid(), 'user_id' => $admin->id, 'image_path' => 'scenes/marketing-drafts/scene.png', 'status' => 'pending', 'theme_id' => 'damascus',
                    'product_id' => $test->createProduct($test->createStoreManagerWithStore()[2])->id,
                ]);
                $test->signInPortal($admin);

                return [[], $scene->id];
            }],
        ]);
    }

    /** Pages that also save something while they answer. @return array<string, array{string, int, Closure(self): array<int, mixed>}> */
    public static function pages(): array
    {
        return self::named([
            'GET admin/notifications' => [200, function (self $test): array {
                $test->createProduct($test->createStoreManagerWithStore()[2], amount: 2);
                $test->signInPortal($test->createAdmin());
                SystemNotification::query()->delete();

                return [];
            }],
            'GET admin/products/{id}/images' => [200, function (self $test): array {
                $product = $test->createProduct($test->createStoreManagerWithStore()[2]);
                $test->signInPortal($test->createAdmin());

                return [[], $product->id];
            }],
            'GET store-manager/return-orders?order_number=DA-350' => [200, function (self $test): array {
                [$manager, , $store] = $test->createStoreManagerWithStore();
                $order = Cart::create(['customer_id' => $test->createCustomer()[1]->id, 'status' => 'completed', 'order_number' => 'DA-350', 'payment_method' => 'cash_on_delivery',
                    'placed_at' => now(), 'total_price_before_coupon' => 100, 'total_price_after_coupon' => 100]);
                $product = $test->createProduct($store);
                $order->productCarts()->create(['product_id' => $product->id, 'count' => 1, 'sum_price' => 100,
                    'product_snapshot' => ['name' => 'Mirror', 'price' => 100, 'product_id' => $product->id]]);
                $test->signInPortal($manager);

                return [];
            }],
        ]);
    }

    /** @return array<string, array{string, int, Closure}> */
    private static function named(array $cases): array
    {
        return array_combine(array_keys($cases), array_map(fn (string $request, array $case): array => [$request, ...$case], array_keys($cases), $cases));
    }

    /** @return array<string, string> a number for each other part of the address */
    private function ids(string $uri): array
    {
        preg_match_all('/\{\w+\??\}/', $uri, $names);

        return array_fill_keys($names[0], '1');
    }

    /** The manager is signed in, and the invoice of the till has two pieces of the product. */
    private function openInvoice(): Product
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        $product->update(['qr_enabled' => true]);
        StoreStockBalance::query()->create(['store_id' => $store->id, 'product_id' => $product->id, 'quantity' => 3]);
        $this->signInPortal($manager);
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => self::TAB, 'realtime_ready' => true])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', ['tab_id' => self::TAB, 'revision' => 0, 'product_id' => $product->id, 'quantity' => 2])->assertOk();

        return $product->fresh();
    }

    /** @return array{sale_id: int, items: list<array<string, mixed>>} the first piece of a sale of three */
    private function soldThree(): array
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $sale = app(PointOfSaleService::class)->confirmSale($store, $manager, [
            'confirmation_key' => (string) Str::uuid(), 'items' => [['product_id' => $this->createProduct($store)->id, 'quantity' => 3, 'unit_price' => null]],
        ]);
        $this->signInPortal($manager);

        return ['sale_id' => $sale['id'], 'items' => [[
            'sale_item_id' => InStoreSale::findOrFail($sale['id'])->items()->sole()->id, 'unit_ordinal' => 1, 'outcome' => 'sellable',
        ]]];
    }

    private function pairingCode(): string
    {
        return $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
    }

    /** From here on the phone asks, with its token and without the manager's session. */
    private function pairPhone(): void
    {
        $code = $this->pairingCode();
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $this->withToken($this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token'));
    }

    private function phoneOfTheTill(): int
    {
        $this->openInvoice();
        $manager = [$this->unencryptedCookies, $this->defaultHeaders];
        $this->pairPhone();
        [$this->unencryptedCookies, $this->defaultHeaders] = $manager;
        auth()->forgetGuards();

        return DB::table('pos_phone_devices')->value('id');
    }

    private function onlineManager(): User
    {
        $manager = User::factory()->create(['type' => 'online-manager', 'password' => 'password123']);
        Store::query()->where('system_key', 'online-store')->sole()->update(['store_manager_id' => StoreManager::create(['user_id' => $manager->id, 'status' => 'active'])->id]);

        return $manager;
    }
}
