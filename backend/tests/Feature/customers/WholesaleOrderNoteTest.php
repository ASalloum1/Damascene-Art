<?php

namespace Tests\Feature\customers;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * Owner, 12 Dec 2026 (58): step 3 of the wholesale form, «ملاحظات على الطلب», keeps its
 * options and adds «أخرى» (`other`), which opens a note box. The note is the request's
 * `notes`, which the admin reads under «ملاحظات الزبون». It is required while «أخرى» is
 * chosen (prototype round 3; open question 6 on #244).
 */
class WholesaleOrderNoteTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->customer] = $this->createCustomer('wholesale-note@example.com');
        $this->signInPortal($this->customer);
    }

    public function test_the_other_note_is_stored_and_the_admin_reads_it_as_the_customer_notes(): void
    {
        $id = $this->send(['customizations' => ['logo', 'other'], 'notes' => '  Engrave the hotel name in Arabic  '])
            ->assertCreated()
            ->assertJsonPath('data.special_order.customizations', ['logo', 'other'])
            ->assertJsonPath('data.special_order.notes', 'Engrave the hotel name in Arabic')
            ->json('data.special_order.id');

        $this->signInPortal($this->createAdmin());
        $this->getJson("/api/admin/special-requests/{$id}")
            ->assertOk()
            ->assertJsonPath('data.request.notes', 'Engrave the hotel name in Arabic');
    }

    public function test_choosing_other_needs_a_note(): void
    {
        foreach ([[], ['notes' => null], ['notes' => '   ']] as $note) {
            $this->send(['customizations' => ['other'], ...$note])
                ->assertStatus(422)
                ->assertJsonValidationErrors('notes');
        }
        $this->send(['customizations' => ['other'], 'notes' => str_repeat('a', 2001)])
            ->assertStatus(422)
            ->assertJsonValidationErrors('notes');
        $this->assertDatabaseCount('special_orders', 0);
    }

    public function test_without_other_there_is_no_note(): void
    {
        $id = $this->send(['customizations' => ['card'], 'notes' => 'A note without «أخرى»'])
            ->assertCreated()
            ->assertJsonPath('data.special_order.notes', null)
            ->json('data.special_order.id');
        $this->assertDatabaseHas('special_orders', ['id' => $id, 'notes' => null]);

        $this->signInPortal($this->createAdmin());
        $this->getJson("/api/admin/special-requests/{$id}")->assertOk()->assertJsonPath('data.request.notes', null);
    }

    public function test_a_custom_order_takes_no_note(): void
    {
        $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [['product_id' => null, 'quantity' => 1, 'description' => 'Mirror frame']],
            'budget' => 250,
            'customizations' => ['other'],
            'notes' => 'Ignored',
        ])
            ->assertCreated()
            ->assertJsonPath('data.special_order.notes', null)
            ->assertJsonPath('data.special_order.customizations', []);
    }

    /** @param  array<string, mixed>  $overrides */
    private function send(array $overrides)
    {
        return $this->postJson('/api/customers/special-orders', array_merge([
            'type' => 'wholesale',
            'lines' => [['product_id' => null, 'quantity' => 2, 'description' => 'Brass key tags']],
            'organization' => ['name' => 'فندق الياسمين', 'type' => 'hotel'],
            'contact' => ['phone' => '+963 944 123 456'],
            'delivery' => ['city' => 'دمشق'],
        ], $overrides));
    }
}
