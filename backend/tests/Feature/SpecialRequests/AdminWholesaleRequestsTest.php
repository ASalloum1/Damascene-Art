<?php

namespace Tests\Feature\SpecialRequests;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #259: a wholesale request («طلب جملة») reaches the admin's board with its type and
 * every field the customer sent, next to the custom orders.
 */
class AdminWholesaleRequestsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_sees_a_wholesale_request_with_every_field_next_to_a_custom_order(): void
    {
        [$customerUser] = $this->createCustomer('board-wholesale@example.com');
        [, , $store] = $this->createStoreManagerWithStore();
        $lantern = $this->createProduct($store, 'Damascus Lantern');
        $this->signInPortal($customerUser);

        $custom = $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [['product_id' => null, 'quantity' => 1, 'description' => 'Mirror frame']],
            'budget' => 250,
        ])->assertCreated()->json('data.special_order.id');
        $wholesale = $this->postJson('/api/customers/special-orders', [
            'type' => 'wholesale',
            'lines' => [
                ['product_id' => $lantern->id, 'quantity' => 40, 'description' => 'Dark copper'],
                ['product_id' => null, 'quantity' => 60, 'description' => 'Brass key tags'],
            ],
            'organization' => ['name' => 'فندق الياسمين', 'type' => 'hotel'],
            'contact' => ['phone' => '+963 944 123 456'],
            'delivery' => ['city' => 'دمشق', 'date' => '2099-01-20'],
            'budget' => 35,
            'budget_basis' => 'unit',
            'customizations' => ['card'],
        ])->assertCreated()->json('data.special_order.id');

        $this->signInPortal($this->createAdmin());

        $this->getJson('/api/admin/special-requests')
            ->assertOk()
            ->assertJsonCount(2, 'data.requests')
            ->assertJsonPath('data.requests.0.id', $wholesale)
            ->assertJsonPath('data.requests.0.type', 'wholesale')
            ->assertJsonPath('data.requests.1.id', $custom)
            ->assertJsonPath('data.requests.1.type', 'custom')
            ->assertJsonPath('data.requests.1.organization', null);

        $this->getJson("/api/admin/special-requests/{$wholesale}")
            ->assertOk()
            ->assertJsonPath('data.request.type', 'wholesale')
            ->assertJsonPath('data.request.organization', ['name' => 'فندق الياسمين', 'type' => 'hotel'])
            ->assertJsonPath('data.request.contact', ['name' => 'Rama Ali', 'phone' => '+963 944 123 456'])
            ->assertJsonPath('data.request.delivery', ['date' => '2099-01-20', 'city' => 'دمشق'])
            ->assertJsonPath('data.request.budget', 35)
            ->assertJsonPath('data.request.budget_basis', 'unit')
            ->assertJsonPath('data.request.customizations', ['card'])
            ->assertJsonPath('data.request.customer.phone', '0999000003')
            ->assertJsonPath('data.request.items.0.product.name', 'Damascus Lantern')
            ->assertJsonPath('data.request.items.0.quantity', 40)
            ->assertJsonPath('data.request.items.1.product', null)
            ->assertJsonPath('data.request.items.1.description', 'Brass key tags');
    }
}
