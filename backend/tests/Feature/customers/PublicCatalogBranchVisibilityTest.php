<?php

namespace Tests\Feature\customers;

use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * ADR 0041 (#322): the public catalog never names, identifies or filters by the
 * branch that supplies a product. These are guest requests with no session (#91).
 */
class PublicCatalogBranchVisibilityTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SOURCE_KEYS = ['store', 'store_id', 'stores', 'store_name', 'source_name', 'sources', 'balances', 'stock_balances', 'store_stock_balances'];

    private Store $qaymariyya;

    private Store $midhatPasha;

    private Product $mirror;

    private Product $tray;

    protected function setUp(): void
    {
        parent::setUp();

        [, , $this->qaymariyya] = $this->createStoreManagerWithStore('qaymariyya@example.com', 'Qaymariyya Branch');
        [, , $this->midhatPasha] = $this->createStoreManagerWithStore('midhat@example.com', 'Midhat Pasha Branch');
        $this->mirror = $this->createLegacyProduct($this->qaymariyya, 'Inlaid Mirror', 150, 120, 6, 'Mosaic Decor');
        $this->tray = $this->createLegacyProduct($this->midhatPasha, 'Engraved Tray', 150, 120, 6, 'Copper Gifts');
        // A per-branch balance, which must stay internal too.
        StoreStockBalance::query()->create([
            'product_id' => $this->mirror->id,
            'store_id' => $this->qaymariyya->id,
            'quantity' => 4,
            'reserved_quantity' => 0,
        ]);
    }

    public function test_public_catalog_responses_carry_no_branch_name_id_or_balances(): void
    {
        $responses = [
            'categories' => $this->getJson('/api/customers/categories'),
            'products' => $this->getJson('/api/customers/products'),
            'product details' => $this->postJson('/api/customers/products/details', ['product_id' => $this->mirror->id]),
            'products by category' => $this->postJson('/api/customers/products/by-category', ['category_id' => $this->mirror->category_id]),
            'search' => $this->getJson('/api/customers/search'),
            'search by name' => $this->getJson('/api/customers/search?q=Inlaid'),
            'category products' => $this->getJson('/api/customers/categories/'.$this->mirror->category_id.'/products'),
            'similar products' => $this->getJson('/api/customers/products/'.$this->mirror->id.'/similar'),
        ];

        foreach ($responses as $label => $response) {
            $response->assertOk();
            foreach (['Qaymariyya Branch', 'Midhat Pasha Branch'] as $branchName) {
                $this->assertStringNotContainsString($branchName, $response->getContent(), "{$label} names a branch.");
            }
            $this->assertSame([], $this->sourcePaths($response->json()), "{$label} carries source fields.");
        }

        // The similar list is not empty, so its product mapping was checked.
        $this->assertSame(['Engraved Tray'], array_column($responses['similar products']->json('data.products'), 'name'));
    }

    public function test_search_ignores_any_branch_id_and_reveals_nothing_about_it(): void
    {
        foreach (['', 'q=Inlaid&', 'q=Gifts&'] as $query) {
            $base = $this->getJson('/api/customers/search?'.$query)->assertOk()->json();

            foreach (["store_id={$this->qaymariyya->id}", "store_id={$this->midhatPasha->id}", 'store_id=999999', "store={$this->midhatPasha->id}"] as $branch) {
                $this->assertSame(
                    $base,
                    $this->getJson('/api/customers/search?'.$query.$branch)->assertOk()->json(),
                    "search?{$query}{$branch} differs from the same search without a branch.",
                );
            }
        }

        $this->assertSame(['Inlaid Mirror', 'Engraved Tray'], array_column($this->getJson('/api/customers/search?store_id=999999')->json('data.products'), 'name'));
    }

    public function test_search_by_a_branch_name_matches_nothing_while_product_and_category_names_still_match(): void
    {
        $this->getJson('/api/customers/search?q=Qaymariyya')
            ->assertOk()
            ->assertJsonCount(0, 'data.products');
        $this->getJson('/api/customers/search?q=Branch')
            ->assertOk()
            ->assertJsonCount(0, 'data.products');

        $this->assertSame(['Inlaid Mirror'], array_column($this->getJson('/api/customers/search?q=Inlaid')->json('data.products'), 'name'));
        $this->assertSame(['Engraved Tray'], array_column($this->getJson('/api/customers/search?q=Copper%20Gifts')->json('data.products'), 'name'));
    }

    public function test_category_routes_ignore_a_branch_id(): void
    {
        $categories = $this->getJson('/api/customers/categories')->assertOk()->json();
        $this->assertSame($categories, $this->getJson("/api/customers/categories?store_id={$this->midhatPasha->id}")->assertOk()->json());

        $path = '/api/customers/categories/'.$this->mirror->category_id.'/products';
        $products = $this->getJson($path)->assertOk()->json();
        $this->assertSame($products, $this->getJson($path."?store_id={$this->midhatPasha->id}")->assertOk()->json());
        $this->assertSame($products, $this->getJson($path.'?store_id=999999')->assertOk()->json());
    }

    /**
     * Dotted paths of every source key anywhere in the payload.
     *
     * @return list<string>
     */
    private function sourcePaths(mixed $payload, string $path = ''): array
    {
        if (! is_array($payload)) {
            return [];
        }

        $found = [];
        foreach ($payload as $key => $value) {
            $here = $path === '' ? (string) $key : $path.'.'.$key;
            if (is_string($key) && in_array($key, self::SOURCE_KEYS, true)) {
                $found[] = $here;
            }
            array_push($found, ...$this->sourcePaths($value, $here));
        }

        return $found;
    }
}
