<?php

namespace Tests\Feature\Demo;

use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\backoffice\ExpensesVendorsService;
use App\Services\backoffice\PointOfSaleService;
use App\Services\backoffice\ProductRequestService;
use App\Services\inventory\StockTransferService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\returns\DamagedInventoryService;
use Database\Seeders\Demo\ShopBooks;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The check that a location's stock, treasury, report and daily log tell the same story (#420). */
class ShopBooksTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private Store $branch;

    private User $manager;

    private Product $box;

    /** Ten boxes come in, two are sold for $240 and one breaks. $15 goes out for wrapping paper. */
    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-24 10:00:00');
        $admin = $this->createAdmin();
        [$this->manager, , $branch] = $this->createStoreManagerWithStore();
        $this->branch = $branch->fresh();
        $this->box = $this->createProduct($this->branch, amount: 0);
        app(ProductRequestService::class)->directAdd($admin, $this->branch, ['product_id' => $this->box->id, 'quantity' => 10], []);

        $this->travelTo('2026-12-25 11:00:00');
        app(PointOfSaleService::class)->confirmSale($this->branch, $this->manager, [
            'confirmation_key' => 'books-sale', 'items' => [['product_id' => $this->box->id, 'quantity' => 2]],
        ]);
        app(DamagedInventoryService::class)->classifyInStoreDamage($this->branch, $this->manager, $this->box->id, 1, 'fell', null);

        $this->travelTo('2026-12-26 12:00:00');
        app(ExpensesVendorsService::class)->createExpense($this->branch, $this->manager, [
            'request_key' => 'books-expense',
            'description' => 'ورق تغليف', 'category' => 'supplies', 'amount' => '15.00',
        ]);
    }

    public function test_work_done_through_the_application_agrees_everywhere(): void
    {
        $this->assertSame([], $this->differences());
        $this->assertSame(7, (int) StoreStockBalance::query()->sole()->quantity);
        $this->assertEquals(225, TreasuryMovement::query()->sum('signed_amount'));
    }

    /** They left the branch with the order, and stand there again, held, while somebody looks for them (ADR 0064). */
    public function test_the_missing_pieces_of_an_order_agree_until_each_is_settled(): void
    {
        $orders = app(OnlineOrderFulfillmentService::class);
        $transfers = app(StockTransferService::class);
        [$order, $piece] = $this->orderOfFive();
        $admin = User::query()->where('type', 'admin')->first();

        $orders->handoff($this->branch, $piece->id, $this->manager);
        $orders->receive($order->id, $piece->id, $admin, 1);
        $this->assertSame([], $this->differences());

        $transfer = StockTransfer::query()->sole()->id;
        $online = User::factory()->create(['type' => 'online-manager', 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->sole()->update(['store_manager_id' => StoreManager::query()->create(['user_id' => $online->id, 'status' => 'active'])->id]);
        $transfers->receive($online, $transfer, 1, 'late');
        $transfers->reportFound($this->manager, $transfer, 1, 'found');
        $transfers->resolveFound($admin, $transfer, 1, 'back');
        $transfers->resolveLost($admin, $transfer, 1, 'ضاعت في الطريق', 'lost');
        $this->assertSame([], $this->differences());

        $orders->cancelOrder($order->id, $admin);
        $transfers->receive($online, $transfer, 1, 'after the end');
        $this->assertSame([], $this->differences());
        // Seven, less five in the order, and one of them was found.
        $this->assertSame([3, 0], array_values(StoreStockBalance::query()->where('store_id', $this->branch->id)->sole()->only(['quantity', 'reserved_quantity'])));
    }

    /** What the branch reports missing itself: one is found for the order, one is lost, and one is found after the order is gone. */
    public function test_the_pieces_that_a_branch_could_not_find_agree_until_each_is_settled(): void
    {
        $orders = app(OnlineOrderFulfillmentService::class);
        $transfers = app(StockTransferService::class);
        [$order, $piece] = $this->orderOfFive();
        $admin = User::query()->where('type', 'admin')->first();

        $orders->reportShortage($this->branch, $piece->id, $this->manager, null, 3, 'shelf');
        $this->assertSame([], $this->differences());

        $transfer = StockTransfer::query()->sole()->id;
        $transfers->reportFound($this->manager, $transfer, 1, 'found');
        $transfers->resolveFound($admin, $transfer, 1, 'for the order');
        $this->assertSame([], $this->differences());
        $transfers->resolveLost($admin, $transfer, 1, 'كُسرت', 'lost');
        $this->assertSame([], $this->differences());

        $orders->cancelOrder($order->id, $admin);
        $transfers->reportFound($this->manager, $transfer, 1, 'found too');
        $transfers->resolveFound($admin, $transfer, 1, 'into the stock');
        $this->assertSame([], $this->differences());
        // Seven, less the one that is lost.
        $this->assertSame([6, 0], array_values(StoreStockBalance::query()->where('store_id', $this->branch->id)->sole()->only(['quantity', 'reserved_quantity'])));
    }

    /** @return array{Cart, OrderItemAllocation} an order that took five of the seven boxes, and what the branch prepares for it */
    private function orderOfFive(): array
    {
        $order = Cart::query()->create([
            'customer_id' => $this->createCustomer()[1]->id, 'status' => 'new', 'order_number' => 'DA-1', 'payment_method' => 'cash_on_delivery',
            'placed_at' => now(), 'total_price_before_coupon' => 500, 'total_price_after_coupon' => 500,
        ]);
        $line = ProductCart::query()->create(['cart_id' => $order->id, 'product_id' => $this->box->id, 'count' => 5, 'sum_price' => 500, 'product_snapshot' => ['name' => $this->box->name]]);
        $piece = OrderItemAllocation::query()->create(['product_cart_id' => $line->id, 'store_id' => $this->branch->id, 'quantity' => 5, 'stock_type' => 'location', 'fulfillment_status' => 'reserved']);
        StoreStockBalance::query()->sole()->decrement('quantity', 5);

        return [$order, $piece];
    }

    public function test_stock_that_nothing_explains_is_named(): void
    {
        StoreStockBalance::query()->where('product_id', $this->box->id)->increment('quantity');

        $this->assertSame([
            ['store' => $this->branch->name, 'what' => "stock of product {$this->box->id}", 'expected' => '7', 'found' => '8'],
        ], $this->differences());
    }

    public function test_money_without_a_paper_and_a_paper_without_money_are_named(): void
    {
        TreasuryMovement::query()->where('movement_type', 'store_expense')->delete();

        $this->assertSame([
            ['store' => $this->branch->name, 'what' => 'treasury movements of store_expense', 'expected' => '-15.00', 'found' => '0.00'],
            ['store' => $this->branch->name, 'what' => 'treasury balance', 'expected' => '225.00', 'found' => '240.00'],
        ], $this->differences());
    }

    public function test_a_drawer_that_pays_out_more_than_it_held_is_named(): void
    {
        TreasuryMovement::query()->where('movement_type', 'store_expense')->update(['posted_at' => '2026-12-25 09:00:00']);

        $this->assertSame([
            ['store' => $this->branch->name, 'what' => 'treasury balance at 2026-12-25 09:00:00', 'expected' => '0.00 or more', 'found' => '-15.00'],
        ], $this->differences());
    }

    /** @return list<array{store: string, what: string, expected: string, found: string}> */
    private function differences(): array
    {
        return app(ShopBooks::class)->differences();
    }
}
