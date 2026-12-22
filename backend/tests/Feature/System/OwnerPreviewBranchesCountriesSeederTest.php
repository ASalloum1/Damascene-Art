<?php

namespace Tests\Feature\System;

use App\Models\User;
use Database\Seeders\E2EBranchSettlementReviewSeeder;
use Database\Seeders\E2ECategoriesSeeder;
use Database\Seeders\E2EDashboardSettlementSeeder;
use Database\Seeders\E2EExpensesVendorsSeeder;
use Database\Seeders\E2EOnlineInventorySeeder;
use Database\Seeders\E2EOnlineManagerSeeder;
use Database\Seeders\E2EOrderFulfillmentSeeder;
use Database\Seeders\E2EProductGallerySeeder;
use Database\Seeders\E2EProductRequestCategorySeeder;
use Database\Seeders\E2EProductRequestSeeder;
use Database\Seeders\E2ERefusalCountSeeder;
use Database\Seeders\E2ERefusedOrderSeeder;
use Database\Seeders\E2ERefusedParcelsSeeder;
use Database\Seeders\E2EShippedOrdersSeeder;
use Database\Seeders\OwnerPreviewAdminUsersStoresSeeder;
use Database\Seeders\OwnerPreviewBranchMapSeeder;
use Database\Seeders\OwnerPreviewCountriesSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * The #363 and #374 owner-preview data, seeded on the Admin E2E stack in the order
 * frontend/Admin-panel/scripts/e2e-stack.js runs it with OWNER_PREVIEW_SEED=1, as staff and the
 * storefront read it through the API.
 */
class OwnerPreviewBranchesCountriesSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        $this->seed();
        $this->seed([
            E2EOnlineInventorySeeder::class,
            E2EProductRequestSeeder::class,
            E2EProductGallerySeeder::class,
            E2EExpensesVendorsSeeder::class,
            E2EOrderFulfillmentSeeder::class,
            E2EOnlineManagerSeeder::class,
            E2EBranchSettlementReviewSeeder::class,
            E2EDashboardSettlementSeeder::class,
            E2ECategoriesSeeder::class,
            E2EProductRequestCategorySeeder::class,
            E2EShippedOrdersSeeder::class,
            E2ERefusalCountSeeder::class,
            E2ERefusedOrderSeeder::class,
            E2ERefusedParcelsSeeder::class,
            OwnerPreviewAdminUsersStoresSeeder::class,
        ]);
    }

    public function test_branch_map_preview_shows_each_english_source_and_location_state(): void
    {
        $this->artisan('db:seed', ['--class' => OwnerPreviewBranchMapSeeder::class])->assertSuccessful();

        // Only active branches with a location reach «فروعنا»: not Bab Touma, the workshop or the catalog branches.
        $branches = collect($this->getJson('/api/customers/branches')->assertOk()->json('branches'))->keyBy('name');
        $this->assertSame(['فرع الصالحية', 'فرع الحميدية', 'فرع باب شرقي'], $branches->keys()->all());
        // Written English, an automatic translation of the current Arabic, and Arabic fallback.
        $this->assertSame('Salihiyah Branch', $branches['فرع الصالحية']['english_name']);
        $this->assertSame('Enter from the market side, beside the pedestrian entrance.', $branches['فرع الصالحية']['english_description']);
        $this->assertSame('Al-Hamidiyah Branch', $branches['فرع الحميدية']['english_name']);
        $this->assertSame('Al-Hamidiyah Souk, Old Damascus', $branches['فرع الحميدية']['english_address']);
        $this->assertSame('', $branches['فرع الحميدية']['english_description']);
        $this->assertSame('Bab Sharqi Branch', $branches['فرع باب شرقي']['english_name']);
        $this->assertSame(['opens' => '10:00', 'closes' => '18:00', 'off' => [5]], collect($branches['فرع الحميدية'])->only('opens', 'closes', 'off')->all());
        $this->assertSame([0], $branches['فرع باب شرقي']['off']);
        $this->assertEqualsWithDelta(33.5217, $branches['فرع الصالحية']['lat'], 0.00001);
        // #368: a branch with a landline and one without, for both states of the card's contact lines.
        $this->assertSame('0112245001', $branches['فرع الصالحية']['landline']);
        $this->assertNull($branches['فرع الحميدية']['landline']);

        $this->signInPortal(User::query()->where('email', 'admin@example.com')->firstOrFail());
        $stores = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->keyBy('name');
        $this->assertFalse($stores['فرع باب توما']['has_location']);
        $this->assertTrue($stores['Old City Workshop']['has_location']);
        $this->assertSame('disabled', $stores['Old City Workshop']['status']);
        $this->assertFalse($stores['Damascene Art Downtown']['has_location']);
        $salihiyah = $stores['فرع الصالحية'];
        $this->assertSame('دمشق، شارع الصالحية، قرب ساحة عرنوس', $salihiyah['address']);
        $this->assertSame('Al Salihiyah Street, near Arnous Square, Damascus', $salihiyah['visit']['address_en']);
        $this->assertSame(['10:00', '22:00', [5]], [$salihiyah['visit']['opens'], $salihiyah['visit']['closes'], $salihiyah['visit']['off']]);
        $this->assertSame(['+963 900000001', '0112245001'], [$salihiyah['phone'], $salihiyah['landline']]);
        $this->assertNull($stores['فرع الحميدية']['landline']);
        // The automatic translation is not written English: the dialog's English fields stay empty.
        $this->assertNull($stores['فرع الحميدية']['visit']['name_en']);
    }

    public function test_countries_preview_gives_a_customer_legacy_and_coded_countries(): void
    {
        $this->artisan('db:seed', ['--class' => OwnerPreviewCountriesSeeder::class])->assertSuccessful();

        $customer = User::query()->where('email', OwnerPreviewCountriesSeeder::CUSTOMER_EMAIL)->firstOrFail();
        $this->signInPortal($customer);
        $countries = collect($this->getJson('/api/customers/addresses')->assertOk()->json('data.addresses'))->pluck('country')->sort()->values()->all();
        $this->assertSame(['DE', 'Syria'], $countries);
        $this->assertNotEmpty($this->getJson('/api/customers/cart-summary')->assertOk()->json('data.product_carts'));
        $orders = collect($this->getJson('/api/customers/orders')->assertOk()->json('data.orders'));
        $order = $orders->firstWhere('shipping.country', 'DE');
        $this->assertNotNull($order, 'The customer should have an order shipped to DE.');

        $this->signInPortal(User::query()->where('email', 'admin@example.com')->firstOrFail());
        $this->getJson("/api/admin/orders/{$order['id']}")->assertOk()->assertJsonPath('data.order.shipping.country', 'DE');
    }
}
