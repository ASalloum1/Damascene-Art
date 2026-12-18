<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProductCartService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\OrderRefusalService;
use Illuminate\Database\Seeder;
use RuntimeException;

/**
 * An order refused at delivery (#297, #301) for the customer, Admin and store-manager E2E stacks.
 * Its own customer, refused-order@example.com, so no other test sees it, buys one Wall Hanging.
 * The order goes through checkout, fulfillment, «شحن» and «رفض عند الاستلام» in the services the
 * apps call; the parcel goes back to «Damascene Art Downtown», whose manager (manager1) is
 * notified as in production.
 */
class E2ERefusedOrderSeeder extends Seeder
{
    public const CUSTOMER = 'refused-order@example.com';

    public const PRODUCT = 'Wall Hanging';

    public const BRANCH = 'Damascene Art Downtown';

    public function run(): void
    {
        // The seeder runs before Reverb starts and nobody is listening yet.
        config(['broadcasting.default' => 'null']);
        $onlineManager = $this->onlineManager();
        $order = $this->placeOrder($this->customer());
        $this->ship($order, $onlineManager);

        app(OrderRefusalService::class)->refuse($order->id, $onlineManager, [
            'reason' => 'no_defect',
            'note' => 'الزبون غيّر رأيه عند الباب',
            'destination_store_id' => Store::query()->where('name', self::BRANCH)->where('kind', 'physical')->firstOrFail()->id,
        ]);
    }

    private function customer(): Customer
    {
        $user = User::query()->updateOrCreate(['email' => self::CUSTOMER], [
            'first_name' => 'Nour',
            'last_name' => 'Haddad',
            'phone' => '0999777782',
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

    private function placeOrder(Customer $customer): Cart
    {
        $user = $customer->user()->firstOrFail();
        app(ProductCartService::class)->store($customer, Product::query()->where('name', self::PRODUCT)->firstOrFail()->id, 1);
        $order = app(CustomerPortalService::class)->checkout($customer, [
            'country' => 'Syria',
            'city' => 'Damascus',
            'street' => 'Qassaa Street',
            'zip_code' => '10013',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => $user->phone,
        ]);

        return Cart::query()->findOrFail($order['id']);
    }

    /** Hands every piece to the online store, receives it and ships the parcel. */
    private function ship(Cart $order, User $onlineManager): void
    {
        $fulfillment = app(OnlineOrderFulfillmentService::class);
        $allocations = OrderItemAllocation::query()
            ->with('store.manager.user')
            ->whereHas('productCart', fn ($query) => $query->where('cart_id', $order->id))
            ->orderBy('id')
            ->get();
        if ($allocations->isEmpty()) {
            throw new RuntimeException("E2ERefusedOrderSeeder.ship: order {$order->id} has no allocation.");
        }
        foreach ($allocations as $allocation) {
            if ($allocation->fulfillment_status === 'reserved') {
                $branchManager = $allocation->store?->manager?->user
                    ?? throw new RuntimeException("E2ERefusedOrderSeeder.ship: store {$allocation->store_id} has no manager.");
                $fulfillment->handoff($allocation->store, $allocation->id, $branchManager);
                $fulfillment->receive($order->id, $allocation->id, $onlineManager);
            }
        }
        $fulfillment->shipOrder($order->id, $onlineManager);
    }
}
