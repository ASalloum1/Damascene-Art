<?php

namespace Tests\Concerns;

use App\Models\Admin;
use App\Models\Category;
use App\Models\Customer;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Support\Facades\Storage;

trait CreatesPortalFixtures
{
    protected function addProductPhoto(Product $product, string $filename): string
    {
        $disk = Storage::disk('public');
        $path = 'tests/'.$product->id.'/'.$filename;
        $disk->put($path, file_get_contents(database_path('seeders/catalog-images/'.$filename)));
        $product->productImages()->create(['image_path' => $path, 'is_primary' => true, 'source' => 'uploaded']);

        return $disk->url($path);
    }

    protected function createAdmin(string $email = 'admin@example.com'): User
    {
        $user = User::query()->create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'phone' => '0999000001',
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'admin',
            'status' => 'active',
        ]);

        Admin::query()->create([
            'user_id' => $user->id,
        ]);

        return $user;
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    protected function createCustomer(string $email = 'customer@example.com'): array
    {
        $user = User::query()->create([
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999000003',
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        $customer = Customer::query()->create([
            'user_id' => $user->id,
        ]);

        return [$user, $customer];
    }

    /**
     * @return array{0: User, 1: StoreManager, 2: Store}
     */
    protected function createStoreManagerWithStore(
        string $email = 'manager@example.com',
        string $storeName = 'Main Store',
    ): array {
        $user = User::query()->create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999000002',
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'active',
        ]);

        $storeManager = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);

        $store = Store::query()->create([
            'store_manager_id' => $storeManager->id,
            'name' => $storeName,
            'description' => 'Flagship handcrafted branch',
            'email' => 'store@example.com',
            'phone' => '0111111111',
            'address' => 'Damascus',
            'status' => 'active',
        ]);

        return [$user, $storeManager, $store];
    }

    /**
     * A product placed in the store's stock the way the #321 migration places a
     * legacy product: a balance row at the store holding the quantity, the store
     * enabled as an online source and the product visible from it (ADR 0043).
     */
    protected function createProduct(
        Store $store,
        string $name = 'Mosaic Mirror',
        float $oldPrice = 150,
        float $newPrice = 120,
        int $amount = 6,
        string $categoryName = 'Handmade Decor',
    ): Product {
        $product = $this->createLegacyProduct($store, $name, $oldPrice, $newPrice, 0, $categoryName);

        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $store->id,
            'quantity' => $amount,
        ]);
        OnlineSourcePreference::query()->updateOrCreate(['store_id' => $store->id], ['enabled' => true]);
        OnlineProductSourcePreference::query()->updateOrCreate(
            ['product_id' => $product->id, 'store_id' => $store->id],
            ['visible' => true],
        );

        return $product;
    }

    /**
     * A product with no location balance rows: its stock is the legacy
     * `products.amount`. Use it when a test builds its own location stock.
     */
    protected function createLegacyProduct(
        Store $store,
        string $name = 'Mosaic Mirror',
        float $oldPrice = 150,
        float $newPrice = 120,
        int $amount = 6,
        string $categoryName = 'Handmade Decor',
    ): Product {
        // Categories are catalog-wide; only stock places a product (ADR 0043).
        $category = Category::query()->firstOrCreate(['name' => $categoryName]);

        return Product::query()->create([
            'category_id' => $category->id,
            'name' => $name,
            'old_price' => $oldPrice,
            'new_price' => $newPrice,
            'amount' => $amount,
            'image' => 'mosaic-mirror.jpg',
            'status' => 'active',
            'average_rate' => 4.7,
        ]);
    }
}
