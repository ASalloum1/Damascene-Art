<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\TreasuryCashCount;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** ADR 0037: the counts, amounts and times inside the staff home's task sentences. */
class DashboardTaskTextTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_branch_tasks_count_pieces_in_the_right_form(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore(storeName: 'Al-Midan Branch');
        $warehouse = $this->systemStore('central-warehouse');
        $this->transfer($manager, $branch, $this->systemStore('online-store'), 2, 'awaiting_sender');
        $this->transfer($manager, $warehouse, $branch, 11, 'in_transit');
        $this->allocation($this->order('ORD-1'), $branch, 3, 'reserved');

        $tasks = $this->tasks($manager, '/api/store-manager/dashboard');

        $this->assertSubtitle($tasks, 'outgoing_transfers_awaiting_dispatch',
            'الكمية: قطعتان · الوجهة: المتجر الإلكتروني · بانتظار تأكيد الإرسال', 'Qty: 2 pieces · Destination: Online Store · Awaiting sender confirmation');
        $this->assertSubtitle($tasks, 'incoming_transfers_awaiting_receipt',
            'الكمية المرسلة: 11 قطعة من المستودع المركزي · بانتظار العدّ والاستلام', 'Sent: 11 pieces from Central Warehouse · Awaiting count & receipt');
        $this->assertSubtitle($tasks, 'order_allocations_awaiting_handoff',
            'الكمية المحجوزة من مخزون الفرع: 3 قطع · بانتظار التسليم للأونلاين', 'Qty: 3 pieces reserved from branch stock · Awaiting handoff to Online');
    }

    public function test_online_tasks_count_pieces_and_products_in_the_right_form(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore(storeName: 'Al-Midan Branch');
        $this->allocation($this->order('ORD-1'), $branch, 1, 'in_transit');
        $ready = $this->order('ORD-2', '1234.50');
        $this->allocation($ready, $branch, 4, 'received');
        $this->allocation($ready, $branch, 1, 'received');

        $tasks = $this->tasks($onlineManager, '/api/online-manager/dashboard');

        $this->assertSubtitle($tasks, 'incoming_allocations_awaiting_receipt',
            'الكمية المرسلة: قطعة واحدة من Al-Midan Branch · بانتظار العدّ وتأكيد الاستلام', 'Sent: 1 piece from Al-Midan Branch · Awaiting count & receipt');
        $this->assertSubtitle($tasks, 'orders_ready_to_ship',
            'المستلم بالكامل: منتجان · قيمة الطلب $1,234.50 · جاهز لتأكيد الشحن', '2 products fully received · Order total $1,234.50 · Ready to dispatch');
        $this->assertSame('طلب عميل مكتمل التجميع · ORD-2', $tasks->firstWhere('key', 'orders_ready_to_ship')['ar']['title']);
    }

    /** Who reported it, and what the order waits for: the branch has none, or handed over more than arrived (ADR 0064). */
    public function test_an_orders_shortage_says_whether_the_pieces_were_handed_over(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore(storeName: 'Al-Midan Branch');
        $this->allocation($this->order('ORD-1'), $branch, 2, 'shortage');
        $this->allocation($this->order('ORD-2'), $branch, 1, 'shortage')->update(['handed_off_at' => now(), 'shortage_reported_at' => now()]);

        $subtitles = $this->tasks($onlineManager, '/api/online-manager/dashboard')->where('key', 'order_shortages_awaiting_decision')
            ->mapWithKeys(fn (array $task): array => [$task['ref'] => [$task['ar']['subtitle'], $task['en']['subtitle']]]);

        $this->assertSame([
            'أبلغ Al-Midan Branch عن نقص قطعتين · الطلب متوقف حتى تختار بديلاً أو تلغيه',
            'Al-Midan Branch reported 2 pieces missing · The order waits until you choose another source or cancel it',
        ], $subtitles['ORD-1']);
        $this->assertSame([
            'لم تصل قطعة واحدة مما سلّمه Al-Midan Branch · الطلب متوقف حتى يصل الباقي أو تختار بديلاً أو تلغيه',
            '1 piece that Al-Midan Branch handed over did not arrive · The order waits until the rest arrives, or you choose another source or cancel it',
        ], $subtitles['ORD-2']);
    }

    public function test_admin_tasks_count_the_missing_pieces_and_tell_the_time_on_the_twelve_hour_clock(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-03 15:05', BusinessDay::timezone())->utc());
        $admin = $this->createAdmin();
        $online = $this->systemStore('online-store');
        $transfer = $this->transfer($admin, $this->systemStore('central-warehouse'), $online, 5, 'shortage');
        $transfer->update(['received_quantity' => 3]);
        $this->allocation($this->order('ORD-1'), $this->systemStore('central-warehouse'), 10, 'reserved');
        TreasuryMovement::query()->create([
            'store_id' => $online->id, 'movement_type' => 'opening_balance', 'source_type' => 'task_text_test', 'source_id' => 1,
            'signed_amount' => '1300.00', 'recorded_by_user_id' => $admin->id, 'posted_at' => now(),
        ]);
        TreasuryCashCount::query()->create([
            'store_id' => $online->id, 'counted_by_user_id' => $admin->id, 'calculated_amount' => '1300.00',
            'actual_amount' => '1287.50', 'variance_amount' => '-12.50', 'counted_at' => now(),
        ]);

        $tasks = $this->tasks($admin, '/api/admin/dashboard');

        $shortage = $tasks->firstWhere('item_id', $transfer->id);
        $this->assertSame('نقص في تحويل Mosaic Mirror: قطعتان', $shortage['ar']['title']);
        $this->assertSame('Shortage on Mosaic Mirror: 2 pieces', $shortage['en']['title']);
        $this->assertSubtitle($tasks, 'warehouse_allocations_awaiting_handoff',
            '10 قطع من منحة المستودع · بانتظار التسليم للأونلاين', '10 pieces from approved warehouse allowance · Awaiting handoff to Online');

        $this->assertSubtitle($tasks, 'cash_count_discrepancies',
            'الرصيد المحسوب $1,300 · المعدود فعلياً $1,287.50 · سجّله Admin User الساعة 03:05 م', 'Calculated $1,300 · Counted $1,287.50 · Recorded by Admin User at 03:05 PM');
        $count = $tasks->firstWhere('key', 'cash_count_discrepancies');
        $this->assertSame('نقص $12.50 في العدّ الفعلي لخزينة '.$online->name, $count['ar']['title']);
        $this->assertSame('$12.50 shortage in Online Store physical cash count', $count['en']['title']);
        $this->assertSame('15:05', $count['time'], 'The task\'s own time stays sortable; the screen formats it.');
    }

    private function assertSubtitle(Collection $tasks, string $key, string $arabic, string $english): void
    {
        $task = $tasks->firstWhere('key', $key);
        $this->assertNotNull($task, $key);
        $this->assertSame([$arabic, $english], [$task['ar']['subtitle'], $task['en']['subtitle']]);
    }

    /** @return Collection<int, array<string, mixed>> */
    private function tasks(User $actor, string $url): Collection
    {
        return collect($this->signInPortal($actor)->getJson($url)->assertOk()->json('data.workbench.tasks'));
    }

    private function systemStore(string $key): Store
    {
        return Store::query()->where('system_key', $key)->firstOrFail();
    }

    private function transfer(User $actor, Store $from, Store $to, int $quantity, string $status): StockTransfer
    {
        $product = $this->createLegacyProduct($from);

        return StockTransfer::query()->create([
            'from_store_id' => $from->id, 'to_store_id' => $to->id, 'product_id' => $product->id, 'product_name' => $product->name,
            'quantity' => $quantity, 'status' => $status, 'created_by_user_id' => $actor->id,
        ]);
    }

    private function order(string $number, string $total = '10.00'): Cart
    {
        [, $customer] = $this->createCustomer($number.'@example.com');

        return Cart::query()->create([
            'customer_id' => $customer->id, 'status' => 'processing', 'order_number' => $number, 'payment_method' => 'cash_on_delivery',
            'total_price_before_coupon' => $total, 'total_price_after_coupon' => $total, 'placed_at' => now(),
        ]);
    }

    private function allocation(Cart $order, Store $from, int $quantity, string $status): OrderItemAllocation
    {
        $line = ProductCart::query()->create([
            'cart_id' => $order->id, 'count' => $quantity, 'sum_price' => '10.00', 'product_snapshot' => ['name' => 'Inlaid Box'],
        ]);

        return OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id, 'store_id' => $from->id, 'quantity' => $quantity, 'stock_type' => 'location', 'fulfillment_status' => $status,
        ]);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'task-text-online@example.com',
            'password' => 'password123', 'type' => 'online-manager', 'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        $this->systemStore('online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
