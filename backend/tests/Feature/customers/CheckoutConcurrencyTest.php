<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreStockBalance;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class CheckoutConcurrencyTest extends TestCase
{
    use CreatesPortalFixtures;

    public function test_two_independent_checkout_workers_competing_for_one_unit_confirm_exactly_one_order(): void
    {
        $connectionName = 'checkout_concurrency_probe';
        $originalConnection = DB::getDefaultConnection();
        $databasePath = tempnam(sys_get_temp_dir(), 'checkout-race-');
        $probeConnection = config('database.connections.sqlite');
        $probeConnection['database'] = $databasePath;
        config(["database.connections.{$connectionName}" => $probeConnection]);
        DB::purge($connectionName);
        config(['database.default' => $connectionName]);
        DB::setDefaultConnection($connectionName);

        try {
            Artisan::call('migrate:fresh', [
                '--database' => $connectionName,
                '--force' => true,
                '--no-interaction' => true,
            ]);

            [$customerOne, $firstCustomer] = $this->createCustomer('race-one@example.com');
            [$customerTwo, $secondCustomer] = $this->createCustomer('race-two@example.com');
            [, , $branch] = $this->createStoreManagerWithStore('race-manager@example.com', 'Race Branch');
            $product = $this->createLegacyProduct($branch, 'Last Unit Bowl', oldPrice: 150, newPrice: 120, amount: 0);
            $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
            $balance = StoreStockBalance::query()->create([
                'product_id' => $product->id,
                'store_id' => $branch->id,
                'quantity' => 1,
            ]);
            OnlineSourcePreference::query()->create([
                'store_id' => $branch->id,
                'enabled' => true,
            ]);
            OnlineProductSourcePreference::query()->create([
                'product_id' => $product->id,
                'store_id' => $branch->id,
                'visible' => true,
            ]);

            foreach ([$firstCustomer, $secondCustomer] as $customer) {
                $cart = Cart::query()->create([
                    'customer_id' => $customer->id,
                    'status' => 'in-progres',
                    'total_price_before_coupon' => 120,
                    'total_price_after_coupon' => 120,
                    'last_items_changed_at' => now(),
                ]);
                ProductCart::query()->create([
                    'cart_id' => $cart->id,
                    'product_id' => $product->id,
                    'count' => 1,
                    'sum_price' => 120,
                ]);
            }

            $workerPath = base_path('tests/Support/checkout-concurrency-worker.php');
            $workerEnvironment = [
                'APP_ENV' => 'testing',
                'APP_KEY' => (string) config('app.key'),
                'DB_CONNECTION' => 'sqlite',
                'DB_DATABASE' => $databasePath,
                'LOG_CHANNEL' => 'stderr',
            ];
            $workers = [
                new Process([PHP_BINARY, $workerPath, (string) $customerOne->id], base_path(), $workerEnvironment, null, 30),
                new Process([PHP_BINARY, $workerPath, (string) $customerTwo->id], base_path(), $workerEnvironment, null, 30),
            ];
            foreach ($workers as $worker) {
                $worker->start();
            }
            foreach ($workers as $worker) {
                $worker->wait();
                self::assertSame(0, $worker->getExitCode(), $worker->getErrorOutput());
            }

            $statuses = array_map(fn (Process $worker): string => $worker->getOutput(), $workers);
            sort($statuses);
            self::assertSame(['placed', 'unavailable'], $statuses);
            self::assertSame(0, (int) $balance->fresh()->quantity);
            self::assertSame(1, Cart::query()->whereNotNull('placed_at')->count());
            self::assertSame(1, DB::table('order_item_allocations')->sum('quantity'));
            self::assertSame(1, Cart::query()->where('status', 'in-progres')->count());
        } finally {
            DB::disconnect($connectionName);
            DB::purge($connectionName);
            config(['database.default' => $originalConnection]);
            DB::setDefaultConnection($originalConnection);
            @unlink($databasePath);
            @unlink($databasePath.'-journal');
            @unlink($databasePath.'-wal');
            @unlink($databasePath.'-shm');
        }
    }
}
