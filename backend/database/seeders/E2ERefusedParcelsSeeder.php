<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\OrderRefusal;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProductCartService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\OrderRefusalService;
use App\Services\online\RefusedParcelService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use RuntimeException;

/**
 * Refused parcels for the #302 E2E tests, each through checkout, «شحن» and «رفض عند الاستلام»
 * (reason «فيه عيب», so no customer's no-defect count moves): one awaiting the online store,
 * one awaiting «Damascene Art Downtown», and one the online manager already received with an
 * intact and a damaged piece. The buyer is a customer of its own, and the clock is 400 days back
 * (as in E2ERefusalCountSeeder) so no stack's figures for today, this week or this year move.
 * Never invoked by the normal DatabaseSeeder.
 */
class E2ERefusedParcelsSeeder extends Seeder
{
    /** Product => [units, destination ('online' or 'branch'), inspected conditions or null]. */
    public const PRODUCTS = [
        'Online Parcel Vase' => [3, 'online', null],
        'Branch Parcel Bowl' => [2, 'branch', null],
        'Inspected Parcel Plate' => [2, 'online', ['intact', 'damaged']],
    ];

    public function run(): void
    {
        // The seeder runs before Reverb starts and nobody is listening yet.
        config(['broadcasting.default' => 'null']);

        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $branch = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();
        $this->setClock(now()->subDays(400));
        try {
            $this->seedParcels($onlineStore, $branch, $onlineManager);
        } finally {
            $this->setClock(null);
        }
    }

    private function seedParcels(Store $onlineStore, Store $branch, User $onlineManager): void
    {
        $customer = $this->customer();
        $category = Category::query()->firstOrCreate(['name' => 'منتجات اختبار الطرود المرفوضة'], ['name_en' => 'Refused Parcels E2E', 'position' => $this->lastCategoryPosition()]);

        foreach (self::PRODUCTS as $name => [$units, $destination, $conditions]) {
            $product = Product::query()->updateOrCreate(
                ['category_id' => $category->id, 'name' => $name],
                ['old_price' => 45, 'new_price' => 45, 'amount' => 0, 'image' => '/storage/wooden-box.jpg', 'status' => 'active'],
            );
            // The online store's own stock: shipping needs nothing from a branch (ADR 0043 places it).
            StoreStockBalance::query()->updateOrCreate(['product_id' => $product->id, 'store_id' => $onlineStore->id], ['quantity' => $units]);

            $order = $this->placeOrder($customer, $product, $units);
            app(OnlineOrderFulfillmentService::class)->shipOrder($order->id, $onlineManager);
            app(OrderRefusalService::class)->refuse($order->id, $onlineManager, [
                'reason' => 'defect',
                'note' => null,
                'destination_store_id' => $destination === 'online' ? $onlineStore->id : $branch->id,
            ]);
            if ($conditions) {
                $refusal = OrderRefusal::query()->where('cart_id', $order->id)->firstOrFail();
                $line = $order->productCarts()->sole();
                app(RefusedParcelService::class)->receive($onlineStore, $onlineManager, $refusal->id, array_map(
                    fn (string $condition, int $index): array => ['product_cart_id' => $line->id, 'unit_ordinal' => $index + 1, 'condition' => $condition],
                    $conditions,
                    array_keys($conditions),
                ));
            }
        }
    }

    private function customer(): Customer
    {
        $user = User::query()->updateOrCreate(['email' => 'refused-parcels@example.com'], [
            'first_name' => 'Lina',
            'last_name' => 'Darwish',
            'phone' => '0999777782',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        return Customer::query()->firstOrCreate(['user_id' => $user->id]);
    }

    private function placeOrder(Customer $customer, Product $product, int $units): Cart
    {
        $user = $customer->user()->firstOrFail();
        if (Cart::query()->where('customer_id', $customer->id)->where('status', 'in-progres')->whereHas('productCarts')->exists()) {
            throw new RuntimeException("E2ERefusedParcelsSeeder.placeOrder: customer {$customer->id} already has items in an open cart.");
        }
        app(ProductCartService::class)->store($customer, $product->id, $units);
        $order = app(CustomerPortalService::class)->checkout($customer, [
            'country' => 'Syria',
            'city' => 'Homs',
            'street' => 'Clock Square',
            'zip_code' => '31001',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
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
