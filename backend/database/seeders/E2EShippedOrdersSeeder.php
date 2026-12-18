<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProductCartService;
use App\Services\online\OnlineOrderFulfillmentService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use RuntimeException;

/**
 * Two shipped online orders for the delivery-outcome E2E tests (#297): customer3 buys one
 * «Delivery Test Lamp» and one «Refusal Test Tray» in separate orders from the online store's
 * own stock. Each goes through checkout and «شحن» like a real order, so its parcel is shipped
 * with nothing left at a branch. The clock runs 400 days back while they are placed and shipped, so
 * no stack's figures for today, this week or this year move; the tests deliver and refuse them at
 * run time. Never invoked by the normal DatabaseSeeder.
 */
class E2EShippedOrdersSeeder extends Seeder
{
    public const PRODUCTS = ['Delivery Test Lamp', 'Refusal Test Tray'];

    public function run(): void
    {
        // The seeder runs before Reverb starts and nobody is listening yet.
        config(['broadcasting.default' => 'null']);

        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();
        $customer = Customer::query()
            ->whereHas('user', fn ($query) => $query->where('email', 'customer3@example.com'))
            ->firstOrFail();
        // A catalog-wide category, after every other one (the Admin's categories test reads the first card);
        // the online store's balance row places each product (ADR 0043).
        $category = Category::query()->firstOrCreate(['name' => 'منتجات اختبار التسليم'], ['name_en' => 'Delivery Outcome E2E', 'position' => $this->lastCategoryPosition()]);

        $this->setClock(now()->subDays(400));
        try {
            foreach (self::PRODUCTS as $name) {
                $product = Product::query()->updateOrCreate(
                    ['category_id' => $category->id, 'name' => $name],
                    ['old_price' => 60, 'new_price' => 60, 'amount' => 0, 'image' => '/storage/wooden-box.jpg', 'status' => 'active'],
                );
                StoreStockBalance::query()->updateOrCreate(
                    ['product_id' => $product->id, 'store_id' => $onlineStore->id],
                    ['quantity' => 1],
                );

                $this->ship($this->placeOrder($customer, $product), $onlineManager);
            }
        } finally {
            $this->setClock(null);
        }
    }

    private function placeOrder(Customer $customer, Product $product): Cart
    {
        $user = $customer->user()->firstOrFail();
        if (Cart::query()->where('customer_id', $customer->id)->where('status', 'in-progres')->whereHas('productCarts')->exists()) {
            throw new RuntimeException("E2EShippedOrdersSeeder.placeOrder: customer {$customer->id} already has items in an open cart.");
        }
        app(ProductCartService::class)->store($customer, $product->id, 1);
        $order = app(CustomerPortalService::class)->checkout($customer, [
            'country' => 'Syria',
            'city' => 'Tartus',
            'street' => 'Port Avenue',
            'zip_code' => '30031',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => $user->phone ?: '0999000003',
        ]);

        return Cart::query()->findOrFail($order['id']);
    }

    /** The one «شحن» call: #298 adds the agreed shipping price here. */
    private function ship(Cart $order, User $onlineManager): void
    {
        app(OnlineOrderFulfillmentService::class)->shipOrder($order->id, $onlineManager);
    }

    /** The next position, so the category sorts after E2ECategoriesSeeder's numbered ones. */
    private function lastCategoryPosition(): int
    {
        return (int) Category::query()->max('position') + 1;
    }

    private function setClock(?Carbon $now): void
    {
        Carbon::setTestNow($now);
        CarbonImmutable::setTestNow($now?->toImmutable());
    }
}
