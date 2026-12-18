<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProductCartService;
use App\Services\online\OnlineOrderFulfillmentService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use RuntimeException;

/**
 * The 3-day return window (#297, #300) for the customer and store-manager E2E stacks. Its own
 * customer, return-window@example.com, so no other test sees these orders, has:
 * - a Wall Hanging delivered 5 days ago, whose window has ended;
 * - a Ramadan Candle Set delivered today, whose window is open.
 * Both orders go through checkout, fulfillment and delivery in the same services the apps call;
 * the first one runs with the clock set 5 days back, so the delivery date is a real one.
 * E2E_RETURN_WINDOW_ORDERS=expired seeds only the first, so a stack's figures for today stay as its
 * other tests expect (the store-manager stack).
 */
class E2EReturnWindowSeeder extends Seeder
{
    private const ADDRESS = [
        'country' => 'Syria',
        'city' => 'Damascus',
        'street' => 'Shaalan Street',
        'zip_code' => '10012',
        'shipping_type' => 'standard',
        'wrapping_type' => 'standard',
        'payment_method' => 'cash_on_delivery',
    ];

    public function run(): void
    {
        // The seeder runs before Reverb starts and nobody is listening yet.
        config(['broadcasting.default' => 'null']);
        $customer = $this->customer();
        $onlineManager = $this->onlineManager();

        $this->setClock(now()->subDays(5));
        try {
            $this->deliver($this->placeOrder($customer, 'Wall Hanging'), $onlineManager);
        } finally {
            $this->setClock(null);
        }
        if (env('E2E_RETURN_WINDOW_ORDERS', 'both') !== 'expired') {
            $this->deliver($this->placeOrder($customer, 'Ramadan Candle Set'), $onlineManager);
        }
    }

    private function customer(): Customer
    {
        $user = User::query()->updateOrCreate(['email' => 'return-window@example.com'], [
            'first_name' => 'Hala',
            'last_name' => 'Saeed',
            'phone' => '0999777781',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        return Customer::query()->firstOrCreate(['user_id' => $user->id]);
    }

    /** The online store's manager: E2EOnlineManagerSeeder's login where that stack seeds it. */
    private function onlineManager(): User
    {
        $user = User::query()->firstOrCreate(['email' => 'online.manager@example.com'], [
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::query()->firstOrCreate(['user_id' => $user->id], ['status' => 'active']);
        Store::query()->where('system_key', 'online-store')->whereNull('store_manager_id')->update(['store_manager_id' => $manager->id]);

        return $user;
    }

    private function placeOrder(Customer $customer, string $productName): Cart
    {
        $user = $customer->user()->firstOrFail();
        app(ProductCartService::class)->store($customer, Product::query()->where('name', $productName)->firstOrFail()->id, 1);
        $order = app(CustomerPortalService::class)->checkout($customer, [
            ...self::ADDRESS,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => $user->phone,
        ]);

        return Cart::query()->findOrFail($order['id']);
    }

    /** Hands every piece to the online store, receives it, ships the parcel and marks it delivered. */
    private function deliver(Cart $order, User $onlineManager): void
    {
        $fulfillment = app(OnlineOrderFulfillmentService::class);
        $allocations = OrderItemAllocation::query()
            ->with('store.manager.user')
            ->whereHas('productCart', fn ($query) => $query->where('cart_id', $order->id))
            ->orderBy('id')
            ->get();
        if ($allocations->isEmpty()) {
            throw new RuntimeException("E2EReturnWindowSeeder.deliver: order {$order->id} has no allocation.");
        }
        foreach ($allocations as $allocation) {
            if ($allocation->fulfillment_status === 'reserved') {
                $branchManager = $allocation->store?->manager?->user
                    ?? throw new RuntimeException("E2EReturnWindowSeeder.deliver: store {$allocation->store_id} has no manager.");
                $fulfillment->handoff($allocation->store, $allocation->id, $branchManager);
                $fulfillment->receive($order->id, $allocation->id, $onlineManager);
            }
        }
        $fulfillment->shipOrder($order->id, $onlineManager);
        app(BackofficeService::class)->updateOrderStatus($order->id, 'completed');
    }

    private function setClock(?Carbon $now): void
    {
        Carbon::setTestNow($now);
        CarbonImmutable::setTestNow($now?->toImmutable());
    }
}
