<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\CustomerReturnRequest;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\PointOfSaleService;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProductCartService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\returns\CustomerReturnRequestService;
use App\Services\returns\CustomerReturnService;
use App\Services\returns\DamagedInventoryService;
use App\Services\treasury\BranchSettlementService;
use App\Support\BusinessDay;
use App\Support\ReturnWindow;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Staff data for the owner's comparison previews (#249). The store-manager E2E stack runs it after
 * its own seeders only when OWNER_PREVIEW_SEED=1; nothing else calls it, so E2E runs are unchanged.
 *
 * Orders, returns, payouts and damage go through the same services the dashboards call, so each
 * row is in a state the app itself can reach. Only the setup a manager does in other screens
 * (online sources, branch stock, Coast opening cash) and one historical checkout fee are
 * written directly. Courier parcels stay empty until #297.
 */
class OwnerPreviewStaffSeeder extends Seeder
{
    private const ADDRESS = [
        'country' => 'Syria',
        'city' => 'Damascus',
        'street' => 'Bab Touma Street',
        'zip_code' => '10011',
        'shipping_type' => 'standard',
        'payment_method' => 'cash_on_delivery',
    ];

    private Store $downtown;

    private Store $coast;

    private User $downtownManager;

    private User $coastManager;

    private User $onlineManager;

    public function run(): void
    {
        // The seeder runs before Reverb starts and nobody is listening yet.
        config(['broadcasting.default' => 'null']);

        $this->downtown = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $this->coast = Store::query()->where('name', 'Damascene Art Coast')->firstOrFail();
        $this->downtownManager = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $this->coastManager = User::query()->where('email', 'manager2@example.com')->firstOrFail();
        $this->onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();
        $customers = collect(['customer1@example.com', 'customer2@example.com', 'customer3@example.com'])
            ->map(fn (string $email): Customer => Customer::query()
                ->whereHas('user', fn ($query) => $query->where('email', $email))
                ->firstOrFail());

        $this->offerOnline([
            [$this->downtown, 'Wooden Box', 12],
            [$this->downtown, 'Copper Tray', 14],
            [$this->downtown, 'Damascus Lantern', 17],
            [$this->coast, 'Ceramic Vase', 12],
            [$this->coast, 'Wall Hanging', 10],
        ]);
        // Coast has no sales in the E2E data, so give its drawer the cash a refund needs.
        TreasuryMovement::query()->updateOrCreate(
            ['source_type' => 'owner_preview_fixture', 'source_id' => $this->coast->id, 'movement_type' => 'opening_cash'],
            ['store_id' => $this->coast->id, 'signed_amount' => '400.00', 'recorded_by_user_id' => $this->coastManager->id, 'posted_at' => now()],
        );

        // Delivered and untouched: the order the owner receives back at the branch desk.
        $receiptOrder = $this->deliver($this->placeOrder($customers[0], [['Wooden Box', 1], ['Copper Tray', 1]]));

        $this->seedReturnRequests($customers);
        $this->seedFulfillmentTasks($customers);
        $this->seedDamage();
        $this->seedPayouts();
        $this->seedSales();

        $readyOrder = $this->placeOrder($customers[0], [['Copper Tray', 1]]);
        $this->prepareForShipment($readyOrder);
        $this->call(E2EProductOrderLimitSeeder::class);

        $this->command?->info("Owner preview: delivered order ready for the in-store return receipt: {$receiptOrder->order_number}");
        $this->command?->info("Owner preview: order ready to ship: {$readyOrder->order_number}");
    }

    private function seedSales(): void
    {
        Coupon::create(['name' => 'Preview', 'code' => 'PREVIEW20', 'type' => 'percentage', 'value' => 20, 'is_active' => true]);
        $today = now(BusinessDay::timezone());
        $previous = Carbon::getTestNow();
        try {
            foreach ([...range(0, ReturnWindow::DAYS + 1), -1] as $age) {
                $store = $age === -1 ? $this->coast : $this->downtown;
                $product = Product::where('name', $age === -1 ? 'Wall Hanging' : 'Damascus Lantern')->firstOrFail();
                $date = $today->copy()->subDays(max(0, $age));
                Carbon::setTestNow($date->copy()->utc());
                $items = [['product_id' => $product->id, 'quantity' => $age === 1 ? 3 : 1]];
                if ($age === 0) {
                    $items[] = ['product_id' => Product::where('name', 'Copper Tray')->firstOrFail()->id, 'quantity' => 2];
                }
                $sale = app(PointOfSaleService::class)->confirmSale($store, $this->managerOf($store), [
                    'confirmation_key' => (string) Str::uuid(), 'items' => $items,
                    'coupon_code' => $age === 0 ? 'PREVIEW20' : null,
                    'final_total' => $age === 1 ? '91.01' : null,
                ]);
                $this->command?->info("{$sale['sale_number']} {$store->name} {$date->toDateString()}");
            }
        } finally {
            Carbon::setTestNow($previous);
        }
    }

    /** @param array<int, array{0: Store, 1: string, 2: int}> $offers */
    private function offerOnline(array $offers): void
    {
        foreach ($offers as [$branch, $name, $quantity]) {
            $product = Product::query()->where('name', $name)->firstOrFail();
            OnlineSourcePreference::query()->updateOrCreate(['store_id' => $branch->id], ['enabled' => true]);
            OnlineProductSourcePreference::query()->updateOrCreate(
                ['product_id' => $product->id, 'store_id' => $branch->id],
                ['visible' => true],
            );
            StoreStockBalance::query()->updateOrCreate(
                ['product_id' => $product->id, 'store_id' => $branch->id],
                ['quantity' => $quantity],
            );
        }
    }

    /** @param array<int, array{0: string, 1: int}> $lines */
    private function placeOrder(Customer $customer, array $lines): Cart
    {
        $user = $customer->user()->firstOrFail();
        if (Cart::query()->where('customer_id', $customer->id)->where('status', 'in-progres')->whereHas('productCarts')->exists()) {
            throw new RuntimeException("OwnerPreviewStaffSeeder.placeOrder: customer {$customer->id} already has items in an open cart.");
        }
        foreach ($lines as [$name, $count]) {
            app(ProductCartService::class)->store($customer, Product::query()->where('name', $name)->firstOrFail()->id, $count);
        }
        $order = app(CustomerPortalService::class)->checkout($customer, [
            ...self::ADDRESS,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => $user->phone ?: '0999000001',
        ]);

        return Cart::query()->findOrFail($order['id']);
    }

    private function prepareForShipment(Cart $order): void
    {
        $fulfillment = app(OnlineOrderFulfillmentService::class);
        foreach ($this->allocations($order) as $allocation) {
            $fulfillment->handoff($allocation->store, $allocation->id, $this->managerOf($allocation->store));
            $fulfillment->receive($order->id, $allocation->id, $this->onlineManager);
        }
    }

    private function deliver(Cart $order): Cart
    {
        $this->prepareForShipment($order);
        app(OnlineOrderFulfillmentService::class)->shipOrder($order->id, $this->onlineManager, 12.50);
        app(BackofficeService::class)->updateOrderStatus($order->id, 'completed');

        return $order->fresh(['productCarts']);
    }

    /** @param Collection<int, Customer> $customers */
    private function seedReturnRequests($customers): void
    {
        $requests = app(CustomerReturnRequestService::class);
        $visits = app(CustomerReturnService::class);

        // An open request nobody has handled yet.
        $waiting = $this->deliver($this->placeOrder($customers[1], [['Damascus Lantern', 2]]));
        $requests->submit($customers[1], $waiting->id, ['items' => [
            ['product_cart_id' => $waiting->productCarts[0]->id, 'unit_ordinal' => 1, 'reason' => 'arrival_damage', 'note' => 'الزجاج مكسور من زاوية.'],
        ]]);

        // A branch inspected one requested piece and promised to take it later: an open promise.
        $promised = $this->deliver($this->placeOrder($customers[2], [['Copper Tray', 2]]));
        $request = $requests->submit($customers[2], $promised->id, ['items' => [
            ['product_cart_id' => $promised->productCarts[0]->id, 'unit_ordinal' => 1, 'reason' => 'customer_preference', 'note' => null],
            ['product_cart_id' => $promised->productCarts[0]->id, 'unit_ordinal' => 2, 'reason' => 'customer_preference', 'note' => null],
        ]]);
        $this->confirmVisit($visits, $this->downtown, $this->downtownManager, $promised, $request, [
            [1, 'promised', 'customer_preference', 'يرجع العميل القطعة الأسبوع القادم.'],
            [2, 'accepted_sellable', 'customer_preference', null],
        ]);

        // This historical order included shipping at checkout. Return it in full at Coast.
        $refunded = $this->deliver($this->placeOrder($customers[0], [['Ceramic Vase', 1], ['Wall Hanging', 1]]));
        $refunded->shipping()->update(['shipping_fee' => 35, 'agreed_shipping_price' => null]);
        $request = $requests->submit($customers[0], $refunded->id, ['items' => [
            ['product_cart_id' => $refunded->productCarts[0]->id, 'unit_ordinal' => 1, 'reason' => 'store_error', 'note' => null],
            ['product_cart_id' => $refunded->productCarts[1]->id, 'unit_ordinal' => 1, 'reason' => 'arrival_damage', 'note' => null],
        ]]);
        $this->confirmVisit($visits, $this->coast, $this->coastManager, $refunded, $request, [
            [1, 'accepted_sellable', 'store_error', null, 0],
            [1, 'accepted_damaged', 'arrival_damage', 'وصلت مخدوشة.', 1],
        ]);

        // One piece accepted as damaged, one turned down, and one the customer has not brought yet.
        $mixed = $this->deliver($this->placeOrder($customers[1], [['Wooden Box', 3]]));
        $request = $requests->submit($customers[1], $mixed->id, ['items' => [
            ['product_cart_id' => $mixed->productCarts[0]->id, 'unit_ordinal' => 1, 'reason' => 'arrival_damage', 'note' => null],
            ['product_cart_id' => $mixed->productCarts[0]->id, 'unit_ordinal' => 2, 'reason' => 'customer_preference', 'note' => null],
            ['product_cart_id' => $mixed->productCarts[0]->id, 'unit_ordinal' => 3, 'reason' => 'customer_preference', 'note' => null],
        ]]);
        $this->confirmVisit($visits, $this->downtown, $this->downtownManager, $mixed, $request, [
            [1, 'accepted_damaged', 'arrival_damage', 'كسر في الغطاء.'],
            [2, 'rejected', 'customer_damage', 'آثار استعمال واضحة.'],
        ]);

        // A walk-in return the branch saved as a draft and has not confirmed.
        $walkIn = $this->deliver($this->placeOrder($customers[2], [['Damascus Lantern', 1]]));
        $visits->createDraft($this->downtown, $this->downtownManager, [
            'order_number' => $walkIn->order_number,
            'items' => [[
                'product_cart_id' => $walkIn->productCarts[0]->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'reason' => 'customer_preference',
                'note' => null,
            ]],
        ]);
    }

    /**
     * @param  array<string, mixed>  $request  CustomerReturnRequestService::customerSummary()
     * @param  array<int, array{0: int, 1: string, 2: string, 3: ?string, 4?: int}>  $units  ordinal, decision, reason, note, line index
     */
    private function confirmVisit(CustomerReturnService $visits, Store $branch, User $manager, Cart $order, array $request, array $units): void
    {
        $returnRequest = CustomerReturnRequest::query()
            ->with('items')
            ->where('cart_id', $order->id)
            ->where('status', 'open')
            ->firstOrFail();
        $items = [];
        foreach ($units as $unit) {
            $line = $order->productCarts[$unit[4] ?? 0];
            $requestItem = $returnRequest->items
                ->first(fn ($item): bool => (int) $item->product_cart_id === (int) $line->id && (int) $item->unit_ordinal === $unit[0]);
            $items[] = [
                'product_cart_id' => $line->id,
                'unit_ordinal' => $unit[0],
                'decision' => $unit[1],
                'reason' => $unit[2],
                'note' => $unit[3],
                'return_request_item_id' => $requestItem?->id,
            ];
        }
        $draft = $visits->createDraft($branch, $manager, [
            'order_number' => $order->order_number,
            'return_request_id' => $returnRequest->id,
            'items' => $items,
        ]);
        $visits->confirmVisit($branch, $manager, $draft['id'], []);
    }

    /** @param Collection<int, Customer> $customers */
    private function seedFulfillmentTasks($customers): void
    {
        $fulfillment = app(OnlineOrderFulfillmentService::class);

        // Waiting at Downtown to be prepared, with a question from the online store.
        $waiting = $this->placeOrder($customers[0], [['Copper Tray', 1], ['Damascus Lantern', 1]]);
        $first = $this->allocations($waiting)->first();
        $fulfillment->onlineMessage($waiting->id, $first->id, $this->onlineManager, 'العميل طلب تغليفاً إضافياً للقطعة.');
        $fulfillment->sourceMessage($this->downtown, $first->id, $this->downtownManager, 'تمام، نجهزها قبل الظهر.');

        // Handed to the courier and on its way to the online store.
        $moving = $this->placeOrder($customers[1], [['Copper Tray', 1]]);
        foreach ($this->allocations($moving) as $allocation) {
            $fulfillment->handoff($allocation->store, $allocation->id, $this->managerOf($allocation->store));
        }

        // Downtown could not find the piece and reported a shortage.
        $short = $this->placeOrder($customers[2], [['Wooden Box', 1]]);
        foreach ($this->allocations($short) as $allocation) {
            $fulfillment->reportShortage($allocation->store, $allocation->id, $this->managerOf($allocation->store), 'القطعة غير موجودة على الرف.');
        }

        // A task for the Coast branch too.
        $this->placeOrder($customers[0], [['Wall Hanging', 1]]);
    }

    private function seedDamage(): void
    {
        $damage = app(DamagedInventoryService::class);
        $damage->classifyInStoreDamage($this->downtown, $this->downtownManager, Product::query()->where('name', 'Copper Tray')->value('id'), 1, 'handling_damage', 'سقطت أثناء الترتيب.');
        $damage->classifyInStoreDamage($this->coast, $this->coastManager, Product::query()->where('name', 'Ceramic Vase')->value('id'), 1, 'in_store_damage', null);
    }

    /** Settled, short under review, in transit and still due at Downtown; settled and in transit at Coast. */
    private function seedPayouts(): void
    {
        $settlements = app(BranchSettlementService::class);
        $send = fn (Store $branch, string $amount, string $key): int => (int) $settlements->send($this->onlineManager, [
            'branch_store_id' => $branch->id,
            'amount' => $amount,
            'idempotency_key' => "owner-preview-send-{$key}",
        ])['settlement']['id'];
        $receive = fn (User $manager, int $settlementId, string $amount, string $key) => $settlements->receive($manager, $settlementId, [
            'amount' => $amount,
            'idempotency_key' => "owner-preview-receive-{$key}",
        ]);

        $receive($this->downtownManager, $send($this->downtown, '100.00', 'downtown-settled'), '100.00', 'downtown-settled');
        $receive($this->downtownManager, $send($this->downtown, '80.00', 'downtown-short'), '60.00', 'downtown-short');
        $send($this->downtown, '50.00', 'downtown-transit');

        $receive($this->coastManager, $send($this->coast, '40.00', 'coast-settled'), '40.00', 'coast-settled');
        $send($this->coast, '30.00', 'coast-transit');
    }

    /** @return Collection<int, OrderItemAllocation> */
    private function allocations(Cart $order)
    {
        $allocations = OrderItemAllocation::query()
            ->with('store')
            ->whereHas('productCart', fn ($query) => $query->where('cart_id', $order->id))
            ->orderBy('id')
            ->get();
        if ($allocations->isEmpty()) {
            throw new RuntimeException("OwnerPreviewStaffSeeder.allocations: order {$order->id} has no branch allocation.");
        }

        return $allocations;
    }

    private function managerOf(Store $store): User
    {
        return match ((int) $store->id) {
            (int) $this->downtown->id => $this->downtownManager,
            (int) $this->coast->id => $this->coastManager,
            default => throw new RuntimeException("OwnerPreviewStaffSeeder.managerOf: store {$store->id} is not a preview branch."),
        };
    }
}
