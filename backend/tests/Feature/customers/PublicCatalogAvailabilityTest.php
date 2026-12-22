<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\Store;
use App\Services\online\OnlineInventoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class PublicCatalogAvailabilityTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_search_uses_legacy_stock_only_until_the_first_balance_even_for_uncategorized_products(): void
    {
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $bowl = $this->createLegacyProduct($online, 'Glass Bowl', amount: 7);
        $bowl->update(['category_id' => null]);
        $this->createLegacyProduct($online, 'Empty Bowl', amount: 0);
        $inventory = app(OnlineInventoryService::class);
        $this->assertSame(7, $inventory->customerAvailability([$bowl])[$bowl->id]);

        $this->getJson('/api/customers/search')->assertOk()
            ->assertJsonPath('data.products.*.id', [$bowl->id])
            ->assertJsonPath('data.products.0.category', null)
            ->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.0.in_stock', true);

        $balance = $bowl->stockBalances()->create(['store_id' => $online->id, 'quantity' => 0]);
        $this->getJson('/api/customers/search?q=Bowl&in_stock=0&store_id=999999')->assertOk()
            ->assertJsonPath('data.products', []);
        $this->postJson('/api/customers/products/details', ['product_id' => $bowl->id])->assertOk()
            ->assertJsonMissingPath('data.product.amount')->assertJsonPath('data.product.in_stock', false);

        $balance->update(['quantity' => 4, 'reserved_quantity' => 3]);
        $this->assertSame(1, $inventory->customerAvailability([$bowl])[$bowl->id]);
        $this->getJson('/api/customers/search?q=Bowl')->assertOk()
            ->assertJsonPath('data.products.*.id', [$bowl->id])
            ->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.0.in_stock', true);
    }

    public function test_shop_returns_the_whole_assortment_with_display_names_for_guests_and_customers(): void
    {
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $this->createLegacyProduct($online, 'Sold out', amount: 0);
        $tray = $this->createLegacyProduct($online, 'صينية نحاس');
        $tray->update(['name_en' => 'Copper Tray']);
        $ids = [$tray->id];
        for ($i = 1; $i <= 9; $i++) {
            $ids[] = $this->createLegacyProduct($online, "Bowl {$i}")->id;
        }

        $products = $this->getJson('/api/customers/search?page=2&per_page=9&in_stock=0')->assertOk()
            ->assertJsonPath('data.products.*.id', $ids)
            ->assertJsonPath('data.products.0.name', 'صينية نحاس')
            ->assertJsonPath('data.products.0.english_name', 'Copper Tray')
            ->assertJsonMissingPath('data.products.0.name_en')
            ->json('data.products');
        $this->getJson("/api/customers/categories/{$tray->category_id}/products")->assertOk()
            ->assertJsonPath('data.products', $products);

        [$customer] = $this->createCustomer();
        $this->signInPortal($customer);
        $this->getJson('/api/customers/search')->assertOk()->assertJsonPath('data.products', $products);
    }

    public function test_category_and_search_list_each_product_once_from_only_enabled_visible_sources(): void
    {
        [, , $first] = $this->createStoreManagerWithStore();
        [, , $second] = $this->createStoreManagerWithStore('second@example.com', 'Second');
        $tray = $this->createProduct($first, 'Tray', amount: 3);
        $tray->stockBalances()->update(['reserved_quantity' => 1]);
        $tray->stockBalances()->create(['store_id' => $second->id, 'quantity' => 4]);
        $source = OnlineSourcePreference::create(['store_id' => $second->id, 'enabled' => true]);
        $tray->onlineSourcePreferences()->create(['store_id' => $second->id, 'visible' => true]);
        $held = $this->createProduct($first, 'Held', amount: 2);
        $held->stockBalances()->update(['reserved_quantity' => 2]);

        $category = "/api/customers/categories/{$tray->category_id}/products";
        $search = "/api/customers/search?category_id={$tray->category_id}";
        $inventory = app(OnlineInventoryService::class);
        $this->assertSame(6, $inventory->customerAvailability([$tray])[$tray->id]);
        $this->getJson($category)->assertOk()
            ->assertJsonPath('data.products.*.id', [$tray->id])
            ->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.0.in_stock', true);
        $this->getJson($search)->assertOk()
            ->assertJsonPath('data.products.*.id', [$tray->id])
            ->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.0.in_stock', true);

        $source->update(['enabled' => false]);
        $this->assertSame(2, $inventory->customerAvailability([$tray])[$tray->id]);
        $this->getJson($category)->assertOk()->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.*.in_stock', [true]);
        $tray->onlineSourcePreferences()->where('store_id', $first->id)->update(['visible' => false]);
        $this->getJson($category)->assertOk()->assertJsonPath('data.products', []);
        $this->getJson($search)->assertOk()->assertJsonPath('data.products', []);

        $source->update(['enabled' => true]);
        $this->assertSame(4, $inventory->customerAvailability([$tray])[$tray->id]);
        $this->getJson($category)->assertOk()->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.*.in_stock', [true]);
    }

    public function test_both_category_routes_limit_warehouse_stock_by_available_units_and_remaining_allowance(): void
    {
        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        $lamp = $this->createProduct($warehouse, 'Lamp', amount: 5);
        $lamp->stockBalances()->update(['reserved_quantity' => 2]);
        $allowance = OnlineWarehouseAllowance::create([
            'product_id' => $lamp->id, 'granted_quantity' => 7, 'consumed_quantity' => 7,
        ]);

        $legacy = fn () => $this->postJson('/api/customers/products/by-category', ['category_id' => $lamp->category_id])->assertOk();
        $category = fn () => $this->getJson("/api/customers/categories/{$lamp->category_id}/products")->assertOk();
        $legacy()->assertJsonPath('data.products', []);
        $category()->assertJsonPath('data.products', []);

        $allowance->update(['granted_quantity' => 9]);
        $inventory = app(OnlineInventoryService::class);
        $this->assertSame(2, $inventory->customerAvailability([$lamp])[$lamp->id]);
        $legacy()->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.*.in_stock', [true]);
        $category()->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.*.in_stock', [true]);

        $allowance->update(['granted_quantity' => 12]);
        $this->assertSame(3, $inventory->customerAvailability([$lamp])[$lamp->id]);
        $legacy()->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.*.in_stock', [true]);
        $category()->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.*.in_stock', [true]);
    }

    public function test_category_counts_include_only_visible_available_products_once_before_shopper_filters(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $tray = $this->createProduct($branch, 'Tray', categoryName: 'Copper');
        $tray->stockBalances()->create(['store_id' => $online->id, 'quantity' => 2]);
        $tray->category->update(['position' => 3]);
        $this->createLegacyProduct($branch, 'Cup', categoryName: 'Copper');
        $this->createProduct($branch, 'Sold out', amount: 0, categoryName: 'Copper');
        $this->createProduct($branch, 'Hidden', categoryName: 'Copper')->update(['online_hidden' => true]);
        $mirror = $this->createProduct($branch, 'Mirror', categoryName: 'Glass');
        $mirror->category->update(['position' => 1]);
        $this->createProduct($branch, 'Paused', categoryName: 'Wood')->category->update(['is_active' => false]);
        $this->createProduct($branch, 'Scarf', amount: 0, categoryName: 'Textiles');
        Category::create(['name' => 'Empty']);
        $this->createProduct($branch, 'Box')->update(['category_id' => null]);

        $this->getJson("/api/customers/categories?q=Tray&category_id={$tray->category_id}&min_price=999")->assertOk()
            ->assertJsonPath('data.categories.*.name', ['Glass', 'Copper'])
            ->assertJsonPath('data.categories.*.products_count', [1, 2]);

        $mirror->stockBalances()->update(['reserved_quantity' => 6]);
        $this->getJson('/api/customers/categories')->assertOk()
            ->assertJsonPath('data.categories.*.name', ['Copper'])
            ->assertJsonPath('data.categories.0.products_count', 2);
    }
}
