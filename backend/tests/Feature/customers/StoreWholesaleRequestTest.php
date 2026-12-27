<?php

namespace Tests\Feature\customers;

use App\Models\Product;
use App\Models\Store;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #259: a signed-in customer sends a wholesale request («طلب جملة») from the stepped
 * form (prototype #244 design C, 59788eac): product lines with at least 2 of each
 * product, then the organization and delivery details.
 */
class StoreWholesaleRequestTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_customer_sends_a_wholesale_request_with_the_organization_and_delivery(): void
    {
        [$user, $customer] = $this->createCustomer('wholesale@example.com');
        $lantern = $this->catalogProduct('Damascus Lantern');
        $tray = $this->catalogProduct('Copper Tray');
        $this->signInPortal($user);
        $date = Carbon::today()->addDays(30)->toDateString();

        $response = $this->postJson('/api/customers/special-orders', $this->wholesale([
            'lines' => [
                ['product_id' => $lantern->id, 'quantity' => 40, 'description' => 'For the corridors'],
                ['product_id' => $tray->id, 'quantity' => 25],
                ['product_id' => null, 'quantity' => 60, 'description' => 'Brass key tags'],
            ],
            'budget' => 6000,
            'budget_basis' => 'total',
            'delivery' => ['city' => 'دمشق', 'date' => $date],
            'customizations' => ['logo', 'gift_wrap'],
        ]));

        $response->assertCreated()
            ->assertJsonPath('data.special_order.type', 'wholesale')
            ->assertJsonMissingPath('data.special_order.status')
            ->assertJsonPath('data.special_order.customer_status', 'pending')
            ->assertJsonPath('data.special_order.budget', 6000)
            ->assertJsonPath('data.special_order.budget_basis', 'total')
            ->assertJsonPath('data.special_order.organization', ['name' => 'فندق الياسمين', 'type' => 'hotel'])
            ->assertJsonPath('data.special_order.contact', ['name' => 'Rama Ali', 'phone' => '+963 944 123 456'])
            ->assertJsonPath('data.special_order.delivery', ['date' => $date, 'city' => 'دمشق'])
            ->assertJsonPath('data.special_order.customizations', ['logo', 'gift_wrap'])
            ->assertJsonPath('data.special_order.items.0.product.id', $lantern->id)
            ->assertJsonPath('data.special_order.items.0.quantity', 40)
            ->assertJsonPath('data.special_order.items.1.description', null)
            ->assertJsonPath('data.special_order.items.2.product', null)
            ->assertJsonPath('data.special_order.items.2.description', 'Brass key tags');

        $this->assertDatabaseHas('special_orders', [
            'id' => $response->json('data.special_order.id'),
            'customer_id' => $customer->id,
            'type' => 'wholesale',
            'organization_name' => 'فندق الياسمين',
            'organization_type' => 'hotel',
            'contact_phone' => '+963 944 123 456',
            'delivery_city' => 'دمشق',
            'budget_basis' => 'total',
        ]);
        $this->assertDatabaseCount('special_order_lines', 3);
    }

    public function test_the_budget_date_and_customizations_are_optional(): void
    {
        [$user] = $this->createCustomer('wholesale-optional@example.com');
        $this->signInPortal($user);

        $this->postJson('/api/customers/special-orders', $this->wholesale())
            ->assertCreated()
            ->assertJsonPath('data.special_order.budget', null)
            ->assertJsonPath('data.special_order.budget_basis', null)
            ->assertJsonPath('data.special_order.delivery', ['date' => null, 'city' => 'دمشق'])
            ->assertJsonPath('data.special_order.customizations', []);
    }

    public function test_each_line_needs_at_least_two_of_its_product(): void
    {
        [$user] = $this->createCustomer('wholesale-minimum@example.com');
        $lantern = $this->catalogProduct('Damascus Lantern');
        $this->signInPortal($user);

        $this->postJson('/api/customers/special-orders', $this->wholesale([
            'lines' => [
                ['product_id' => $lantern->id, 'quantity' => 1],
                ['product_id' => null, 'quantity' => 1, 'description' => 'Key tags'],
                ['product_id' => null, 'quantity' => 2, 'description' => 'Coasters'],
            ],
        ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['lines.0.quantity', 'lines.1.quantity'])
            ->assertJsonMissingValidationErrors(['lines.2.quantity']);

        // A custom order keeps its minimum of 1.
        $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [['product_id' => $lantern->id, 'quantity' => 1]],
            'budget' => 100,
        ])->assertCreated();

        $this->assertDatabaseCount('special_orders', 1);
    }

    /** The site's day (Asia/Damascus) decides «after today», not the server's UTC day. */
    public function test_the_delivery_date_must_be_after_today_in_the_site_time_zone(): void
    {
        [$user] = $this->createCustomer('wholesale-date@example.com');
        $this->signInPortal($user);
        // 01:00 on 14 December in Damascus (UTC+3) is still 13 December in UTC.
        $this->travelTo(Carbon::parse('2026-12-13 22:00:00', 'UTC'));

        $this->postJson('/api/customers/special-orders', $this->wholesale([
            'delivery' => ['city' => 'دمشق', 'date' => '2026-12-14'],
        ]))->assertStatus(422)->assertJsonValidationErrors(['delivery.date']);

        $this->postJson('/api/customers/special-orders', $this->wholesale([
            'delivery' => ['city' => 'دمشق', 'date' => '2026-12-15'],
        ]))->assertCreated();
    }

    public function test_the_organization_phone_and_city_are_required_and_checked(): void
    {
        [$user] = $this->createCustomer('wholesale-rules@example.com');
        $this->signInPortal($user);

        $this->postJson('/api/customers/special-orders', [
            'type' => 'wholesale',
            'lines' => [['product_id' => null, 'quantity' => 2, 'description' => 'Key tags']],
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['organization.name', 'organization.type', 'contact.phone', 'delivery.city'])
            ->assertJsonMissingValidationErrors(['budget']);

        $this->postJson('/api/customers/special-orders', $this->wholesale([
            'organization' => ['name' => 'فندق الياسمين', 'type' => 'castle'],
            'contact' => ['phone' => 'call me'],
            'delivery' => ['city' => 'دمشق', 'date' => Carbon::today()->toDateString()],
            'budget' => 0,
            'budget_basis' => 'weekly',
            'customizations' => ['logo', 'fireworks'],
        ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors([
                'organization.type', 'contact.phone', 'delivery.date', 'budget', 'budget_basis', 'customizations.1',
            ]);

        // Too few digits for a phone number.
        $this->postJson('/api/customers/special-orders', $this->wholesale(['contact' => ['phone' => '+963 12']]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['contact.phone']);

        // «أخرى» needs a description; a catalog line does not.
        $this->postJson('/api/customers/special-orders', $this->wholesale([
            'lines' => [['product_id' => null, 'quantity' => 2, 'description' => '']],
        ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['lines.0.description']);

        $this->assertDatabaseCount('special_orders', 0);
    }

    public function test_a_custom_order_keeps_no_wholesale_fields(): void
    {
        [$user] = $this->createCustomer('custom-no-wholesale@example.com');
        $this->signInPortal($user);

        $id = $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [['product_id' => null, 'quantity' => 1, 'description' => 'Mirror frame']],
            'budget' => 250,
            'budget_basis' => 'unit',
            'organization' => ['name' => 'Ignored', 'type' => 'hotel'],
            'contact' => ['phone' => '+963 944 123 456'],
        ])
            ->assertCreated()
            ->assertJsonPath('data.special_order.organization', null)
            ->assertJsonPath('data.special_order.contact', null)
            ->assertJsonPath('data.special_order.budget_basis', null)
            ->json('data.special_order.id');

        $this->assertDatabaseHas('special_orders', [
            'id' => $id,
            'type' => 'custom',
            'organization_name' => null,
            'contact_phone' => null,
            'budget_basis' => null,
        ]);
    }

    public function test_a_guest_gets_401(): void
    {
        $this->postJson('/api/customers/special-orders', $this->wholesale())
            ->assertStatus(401);

        $this->assertDatabaseCount('special_orders', 0);
    }

    public function test_a_wholesale_request_notifies_the_admin_as_a_wholesale_request(): void
    {
        [$user] = $this->createCustomer('wholesale-notify@example.com');
        $this->signInPortal($user);

        $id = $this->postJson('/api/customers/special-orders', $this->wholesale())
            ->assertCreated()
            ->json('data.special_order.id');

        $this->assertDatabaseHas('system_notifications', [
            'audience' => 'admin',
            'store_id' => null,
            'title' => "طلب جملة جديد \u{2066}#{$id}\u{2069}",
            'description' => "من \u{2068}Rama Ali\u{2069}: \u{2068}فندق الياسمين\u{2069}.",
            'link' => '/admin/special-requests?request='.$id,
        ]);
        $this->assertDatabaseCount('system_notifications', 1);
    }

    /**
     * A valid wholesale request with one «أخرى» line; `$overrides` replaces or adds fields.
     *
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function wholesale(array $overrides = []): array
    {
        return array_merge([
            'type' => 'wholesale',
            'lines' => [['product_id' => null, 'quantity' => 2, 'description' => 'Brass key tags engraved with the room number']],
            'organization' => ['name' => 'فندق الياسمين', 'type' => 'hotel'],
            'contact' => ['phone' => '+963 944 123 456'],
            'delivery' => ['city' => 'دمشق'],
        ], $overrides);
    }

    private function catalogProduct(string $name): Product
    {
        $store = Store::query()->first() ?? $this->createStoreManagerWithStore('wholesale-manager@example.com')[2];

        return $this->createProduct($store, $name);
    }
}
