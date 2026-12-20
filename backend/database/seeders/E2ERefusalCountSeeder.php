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
use App\Services\online\OrderRefusalService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use RuntimeException;

/**
 * «مرات الرفض بلا عيب» (#303) and courier prices (#298) for all three E2E stacks. Its own customer,
 * refusal-count@example.com, so no other test sees these orders, refused two parcels at the door:
 * - «Refusal Count Bowl» without a defect (it counts);
 * - «Refusal Count Jug» with a defect (it does not).
 * Each order goes through checkout, «شحن» and «رفض عند الاستلام» in the services the apps call,
 * with the clock 400 days back so no stack's figures for today, this week or this year move.
 * Needs the online manager seeded by E2EOnlineManagerSeeder or E2ERefusedOrderSeeder.
 */
class E2ERefusalCountSeeder extends Seeder
{
    public const CUSTOMER = 'refusal-count@example.com';

    /** Product name => refusal reason. */
    public const REFUSALS = ['Refusal Count Bowl' => 'no_defect', 'Refusal Count Jug' => 'defect'];

    public function run(): void
    {
        // The seeder runs before Reverb starts and nobody is listening yet.
        config(['broadcasting.default' => 'null']);
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();

        $this->setClock(now()->subDays(400));
        try {
            $customer = $this->customer();
            // A catalog-wide category, after every other one (the Admin's categories test reads the first card);
            // the online store's balance row places each product (ADR 0043).
            $category = Category::query()->firstOrCreate(['name' => 'منتجات اختبار عداد الرفض'], ['name_en' => 'Refusal Count E2E', 'position' => $this->lastCategoryPosition()]);
            foreach (self::REFUSALS as $name => $reason) {
                $product = Product::query()->updateOrCreate(
                    ['category_id' => $category->id, 'name' => $name],
                    ['old_price' => 45, 'new_price' => 45, 'amount' => 0, 'image' => '/storage/wooden-box.jpg', 'status' => 'active', 'online_hidden' => false],
                );
                StoreStockBalance::query()->updateOrCreate(
                    ['product_id' => $product->id, 'store_id' => $onlineStore->id],
                    ['quantity' => 1],
                );
                $order = $this->placeOrder($customer, $product);
                app(OnlineOrderFulfillmentService::class)->shipOrder($order->id, $onlineManager, 12.50);
                app(OrderRefusalService::class)->refuse($order->id, $onlineManager, [
                    'reason' => $reason,
                    'destination_store_id' => $onlineStore->id,
                ]);
                // Keep the historical orders without adding a category to the storefront (#323).
                $product->update(['online_hidden' => true]);
            }
        } finally {
            $this->setClock(null);
        }
    }

    private function customer(): Customer
    {
        $user = User::query()->updateOrCreate(['email' => self::CUSTOMER], [
            'first_name' => 'Nour',
            'last_name' => 'Haddad',
            'phone' => '0999777791',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        return Customer::query()->firstOrCreate(['user_id' => $user->id]);
    }

    private function placeOrder(Customer $customer, Product $product): Cart
    {
        $user = $customer->user()->firstOrFail();
        if (Cart::query()->where('customer_id', $customer->id)->where('status', 'in-progres')->whereHas('productCarts')->exists()) {
            throw new RuntimeException("E2ERefusalCountSeeder.placeOrder: customer {$customer->id} already has items in an open cart.");
        }
        app(ProductCartService::class)->store($customer, $product->id, 1);
        $order = app(CustomerPortalService::class)->checkout($customer, [
            'country' => 'Syria',
            'city' => 'Homs',
            'street' => 'Al-Hamra Street',
            'zip_code' => '31001',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => $user->phone,
        ]);

        return Cart::query()->findOrFail($order['id']);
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
