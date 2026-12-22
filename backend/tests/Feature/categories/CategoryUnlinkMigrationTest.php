<?php

namespace Tests\Feature\categories;

use App\Models\Product;
use App\Models\Store;
use App\Services\online\OnlineInventoryService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #328: categories that share an Arabic name merge into the oldest, then the
 * category→branch link is dropped. Runs the #321 placement, the merge and the
 * drop in migrator order on a non-transactional SQLite database, the way
 * `php artisan migrate` runs them, so the categories rebuild cannot null any
 * product's category.
 */
class CategoryUnlinkMigrationTest extends TestCase
{
    use CreatesPortalFixtures;

    private const PLACEMENT = 'database/migrations/2026_12_17_000001_place_products_in_their_category_branch_stock.php';

    private const MERGE = 'database/migrations/2026_12_19_000001_merge_categories_with_the_same_arabic_name.php';

    private const UNLINK = 'database/migrations/2026_12_19_000002_drop_the_category_branch_link.php';

    private string $previousConnection;

    protected function setUp(): void
    {
        parent::setUp();

        $connectionName = 'category_unlink_probe';
        $this->previousConnection = DB::getDefaultConnection();
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = ':memory:';
        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);
        Artisan::call('migrate', ['--database' => $connectionName, '--force' => true]);

        // Back to the schema before #328: categories still carry a nullable store_id.
        $this->migration(self::UNLINK)->down();
        $this->migration(self::MERGE)->down();
    }

    protected function tearDown(): void
    {
        DB::purge(DB::getDefaultConnection());
        DB::setDefaultConnection($this->previousConnection);

        parent::tearDown();
    }

    public function test_same_named_categories_merge_into_the_oldest_and_no_product_leaves_its_branch_or_the_store(): void
    {
        [$managerA, , $branchA] = $this->createStoreManagerWithStore('a@example.com', 'Branch A');
        [$managerB, , $branchB] = $this->createStoreManagerWithStore('b@example.com', 'Branch B');

        // One category per branch under the same Arabic name, as the old per-branch model forced.
        $copperA = $this->oldCategory('نحاسيات', $branchA, null);
        $copperB = $this->oldCategory('نحاسيات قديمة', $branchB, null);
        $copperB2 = $this->oldCategory('نحاسيات', $branchB, 'Copperware');
        // The oldest copy was switched off; a newer copy of the same name is still on.
        $glassA = $this->oldCategory('زجاجيات', $branchA, null, active: false);
        $glassB = $this->oldCategory('زجاجيات', $branchB, 'Glassware');
        $mirrors = $this->oldCategory('مرايا', $branchB, 'Mirrors');

        $tray = $this->oldProduct('Copper Tray', $copperA, 4);
        $jug = $this->oldProduct('Copper Jug', $copperB2, 6);
        $cup = $this->oldProduct('Copper Cup', $copperB, 2);
        $lamp = $this->oldProduct('Glass Lamp', $glassB, 5);
        $vase = $this->oldProduct('Glass Vase', $glassA, 3);
        $mirror = $this->oldProduct('Wall Mirror', $mirrors, 7);
        $loose = $this->oldProduct('Loose Bowl', null, 8);
        $products = [$tray, $jug, $cup, $lamp, $vase, $mirror, $loose];

        $categoriesBefore = DB::table('categories')->count();
        $onlineBefore = $this->onlineAvailability($products);

        $this->migration(self::PLACEMENT)->up();
        $this->migration(self::MERGE)->up();
        $this->migration(self::UNLINK)->up();

        // Every product survives with its category merged into the oldest copy.
        $this->assertSame(count($products), Product::query()->count());
        $this->assertSame($categoriesBefore - 2, DB::table('categories')->count());
        $this->assertSame($copperA, $this->categoryOf($tray));
        $this->assertSame($copperA, $this->categoryOf($jug));
        $this->assertSame($copperB, $this->categoryOf($cup), 'Only an exact Arabic name merges.');
        $this->assertSame($glassA, $this->categoryOf($lamp));
        $this->assertSame($glassA, $this->categoryOf($vase));
        $this->assertSame($mirrors, $this->categoryOf($mirror));
        $this->assertNull($this->categoryOf($loose));

        // The kept copy takes a missing English name from a merged copy, and stays on when any copy was on.
        $this->assertSame('Copperware', DB::table('categories')->where('id', $copperA)->value('name_en'));
        $this->assertTrue((bool) DB::table('categories')->where('id', $glassA)->value('is_active'));

        // The saved order closes its gaps, as deleting a category does.
        $this->assertSame(
            [$copperA => 1, $copperB => 2, $glassA => 3, $mirrors => 4],
            DB::table('categories')->orderBy('position')->pluck('position', 'id')->map(fn ($position): int => (int) $position)->all(),
        );

        // The link is gone, and the Arabic name is now unique in the database.
        $this->assertFalse(Schema::hasColumn('categories', 'store_id'));
        try {
            DB::table('categories')->insert(['name' => 'مرايا', 'created_at' => now(), 'updated_at' => now()]);
            $this->fail('A second category named مرايا was saved.');
        } catch (QueryException) {
            $this->assertSame(1, DB::table('categories')->where('name', 'مرايا')->count());
        }

        // No product leaves the online store. The vase was hidden by its switched-off copy
        // and now shows under the merged category, which a same-named copy kept on.
        $this->assertSame('hidden', $onlineBefore[$vase->id]);
        $this->assertSame(array_replace($onlineBefore, [$vase->id => 3]), $this->onlineAvailability($products));

        // No product leaves its branch: POS at each branch still finds exactly its products.
        $this->assertSame($this->ids([$tray, $vase]), $this->posProducts($managerA));
        $this->assertSame($this->ids([$jug, $cup, $lamp, $mirror]), $this->posProducts($managerB));
    }

    public function test_dropping_the_link_keeps_every_product_category_and_categories_index(): void
    {
        $this->migration(self::MERGE)->up();
        $category = $this->oldCategory('نحاسيات', Store::query()->where('system_key', 'central-warehouse')->firstOrFail(), 'Copperware');
        $product = $this->oldProduct('Copper Tray', $category, 1);

        $this->migration(self::UNLINK)->up();

        $this->assertSame($category, $this->categoryOf($product));
        $this->assertContains('categories_name_unique', collect(DB::select('PRAGMA index_list(categories)'))->pluck('name')->all());
        $productKey = collect(DB::select('PRAGMA foreign_key_list(products)'))->firstWhere('from', 'category_id');
        $this->assertSame('SET NULL', $productKey->on_delete);

        // down() restores an empty, nullable link; the merge cannot be undone and stays.
        $this->migration(self::UNLINK)->down();
        $this->assertTrue(Schema::hasColumn('categories', 'store_id'));
        $this->assertNull(DB::table('categories')->where('id', $category)->value('store_id'));
        $this->assertSame($category, $this->categoryOf($product));
    }

    private function migration(string $path): Migration
    {
        return require base_path($path);
    }

    private function oldCategory(string $name, Store $store, ?string $nameEn, bool $active = true): int
    {
        return DB::table('categories')->insertGetId([
            'store_id' => $store->id, 'name' => $name, 'name_en' => $nameEn, 'is_active' => $active,
            'position' => DB::table('categories')->count() + 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function oldProduct(string $name, ?int $categoryId, int $amount): Product
    {
        return Product::query()->create([
            'category_id' => $categoryId, 'name' => $name, 'old_price' => 50, 'new_price' => 40, 'amount' => $amount, 'status' => 'active',
        ]);
    }

    private function categoryOf(Product $product): ?int
    {
        $id = DB::table('products')->where('id', $product->id)->value('category_id');

        return $id === null ? null : (int) $id;
    }

    /** @param  list<Product>  $products */
    private function ids(array $products): array
    {
        return collect($products)->pluck('id')->sort()->values()->all();
    }

    private function posProducts($manager): array
    {
        $this->signInPortal($manager);
        $ids = collect(['Copper', 'Glass', 'Mirror', 'Bowl'])
            ->flatMap(fn (string $term): array => $this->getJson('/api/store-manager/pos/products?search='.$term)->assertOk()->json('data.products'))
            ->pluck('id')->unique()->sort()->values()->all();

        return $ids;
    }

    /** @param  list<Product>  $products */
    private function onlineAvailability(array $products): array
    {
        return collect($products)->mapWithKeys(function (Product $product): array {
            $response = $this->postJson('/api/customers/products/details', ['product_id' => $product->id]);

            if ($response->status() === 404) {
                return [$product->id => 'hidden'];
            }
            // Customers never receive the stock count (D14), so read the online balance on the server.
            $response->assertOk()->assertJsonMissingPath('data.product.amount');

            return [$product->id => app(OnlineInventoryService::class)->customerAvailability([$product->fresh()])[$product->id]];
        })->all();
    }
}
