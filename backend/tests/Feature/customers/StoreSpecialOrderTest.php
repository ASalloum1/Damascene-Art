<?php

namespace Tests\Feature\customers;

use App\Models\Product;
use App\Models\Store;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #258: a signed-in customer sends a custom order («طلب مخصص») from the stepped form:
 * product lines (a catalog product or «أخرى» with a description, and a quantity),
 * a budget and an optional reference photo.
 */
class StoreSpecialOrderTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** An 8x8 PNG; the test environment has no GD, so UploadedFile::fake()->image() is unavailable. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    public function test_customer_sends_a_custom_order_with_a_catalog_line_and_an_other_line(): void
    {
        [$user, $customer] = $this->createCustomer('custom-order@example.com');
        $product = $this->catalogProduct();
        $this->signInPortal($user);

        $response = $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [
                ['product_id' => $product->id, 'quantity' => 2, 'description' => 'A wider frame'],
                ['product_id' => null, 'quantity' => 1, 'description' => 'Inlaid jewelry box, 25x15 cm'],
            ],
            'budget' => 450,
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.special_order.type', 'custom')
            ->assertJsonMissingPath('data.special_order.status')
            ->assertJsonPath('data.special_order.customer_status', 'pending')
            ->assertJsonPath('data.special_order.budget', 450)
            ->assertJsonPath('data.special_order.photo_url', null)
            ->assertJsonPath('data.special_order.items.0.product.id', $product->id)
            ->assertJsonPath('data.special_order.items.0.quantity', 2)
            ->assertJsonPath('data.special_order.items.0.description', 'A wider frame')
            ->assertJsonPath('data.special_order.items.1.product', null)
            ->assertJsonPath('data.special_order.items.1.quantity', 1)
            ->assertJsonPath('data.special_order.items.1.description', 'Inlaid jewelry box, 25x15 cm');

        $id = $response->json('data.special_order.id');
        $this->assertDatabaseHas('special_orders', [
            'id' => $id,
            'customer_id' => $customer->id,
            'type' => 'custom',
            'status' => 'new',
            'is_read' => false,
            'pudget' => 450,
        ]);
        $this->assertDatabaseHas('special_order_lines', [
            'special_order_id' => $id,
            'position' => 1,
            'product_id' => $product->id,
            'product_name' => 'Mosaic Mirror',
            'quantity' => 2,
        ]);
        $this->assertDatabaseHas('special_order_lines', [
            'special_order_id' => $id,
            'position' => 2,
            'product_id' => null,
            'quantity' => 1,
        ]);
    }

    public function test_reference_photo_is_stored_on_the_public_disk(): void
    {
        Storage::fake('public');
        [$user] = $this->createCustomer('custom-photo@example.com');
        $this->signInPortal($user);

        $response = $this->post('/api/customers/special-orders', $this->multipart([
            'photo' => UploadedFile::fake()->createWithContent('reference.png', base64_decode(self::PNG_BASE64)),
        ]), ['Accept' => 'application/json']);

        $response->assertCreated();
        $url = $response->json('data.special_order.photo_url');
        $this->assertIsString($url);
        $this->assertStringStartsWith('/storage/special-orders/', $url);
        Storage::disk('public')->assertExists(substr($url, strlen('/storage/')));
    }

    public function test_reference_photo_accepts_ten_megabytes_and_rejects_more(): void
    {
        Storage::fake('public');
        [$user] = $this->createCustomer('custom-photo-size@example.com');
        $this->signInPortal($user);
        $photo = fn (int $kilobytes) => UploadedFile::fake()
            ->createWithContent('reference.png', base64_decode(self::PNG_BASE64))
            ->size($kilobytes);

        $this->post('/api/customers/special-orders', $this->multipart(['photo' => $photo(10240)]), ['Accept' => 'application/json'])
            ->assertCreated();
        $this->post('/api/customers/special-orders', $this->multipart(['photo' => $photo(10241)]), ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['photo']);

        $this->assertDatabaseCount('special_orders', 1);
    }

    public function test_reference_photo_rejects_non_images_and_urls(): void
    {
        Storage::fake('public');
        [$user] = $this->createCustomer('custom-photo-type@example.com');
        $this->signInPortal($user);

        $this->post('/api/customers/special-orders', $this->multipart([
            'photo' => UploadedFile::fake()->createWithContent('reference.pdf', '%PDF-1.4 not an image'),
        ]), ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['photo']);
        $this->postJson('/api/customers/special-orders', $this->multipart(['photo' => 'https://example.com/reference.jpg']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['photo']);

        $this->assertDatabaseCount('special_orders', 0);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    /** #375: a sold-out product's page asks for one like it; staff-hidden products stay refused. */
    public function test_a_sold_out_product_is_accepted_and_a_hidden_one_is_not(): void
    {
        [$user] = $this->createCustomer('custom-sold-out@example.com');
        $this->signInPortal($user);
        $product = $this->catalogProduct();
        $product->forceFill(['amount' => 0])->save();
        $product->stockBalances()->update(['quantity' => 0]);
        $this->postJson('/api/customers/products/details', ['product_id' => $product->id])
            ->assertOk()
            ->assertJsonPath('data.product.in_stock', false);

        $lines = fn (): array => $this->multipart(['lines' => [['product_id' => $product->id, 'quantity' => 1]]]);
        $this->postJson('/api/customers/special-orders', $lines())
            ->assertCreated()
            ->assertJsonPath('data.special_order.items.0.product.id', $product->id);

        $product->update(['online_hidden' => true]);
        $this->postJson('/api/customers/special-orders', $lines())
            ->assertStatus(422)
            ->assertJsonValidationErrors(['lines.0.product_id']);
    }

    /** «صِف ما تحتاجه»: optional on a catalog line, required on an «أخرى» line (owner, 11 Dec 2026). */
    public function test_a_line_description_is_optional_for_a_catalog_product_and_required_for_other(): void
    {
        [$user] = $this->createCustomer('custom-describe@example.com');
        $product = $this->catalogProduct();
        $this->signInPortal($user);

        // «أخرى» without a description, given empty or left out, is refused line by line.
        $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [
                ['product_id' => $product->id, 'quantity' => 1],
                ['product_id' => null, 'quantity' => 1, 'description' => '   '],
                ['product_id' => null, 'quantity' => 1],
            ],
            'budget' => 100,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['lines.1.description', 'lines.2.description'])
            ->assertJsonMissingValidationErrors(['lines.0.description']);
        $this->assertDatabaseCount('special_orders', 0);

        // A catalog line goes without one, given empty or left out.
        $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [
                ['product_id' => $product->id, 'quantity' => 1],
                ['product_id' => $product->id, 'quantity' => 2, 'description' => ''],
            ],
            'budget' => 100,
        ])
            ->assertCreated()
            ->assertJsonPath('data.special_order.items.0.description', null)
            ->assertJsonPath('data.special_order.items.1.description', null);
    }

    public function test_validation_rules_for_lines_and_budget(): void
    {
        [$user] = $this->createCustomer('custom-rules@example.com');
        $hidden = $this->catalogProduct('Hidden Lantern', 'hidden');
        $this->signInPortal($user);

        // No lines, no budget.
        $this->postJson('/api/customers/special-orders', ['type' => 'custom', 'lines' => [], 'budget' => ''])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['lines', 'budget']);

        // «أخرى» needs a description; a quantity is a whole number from 1; a budget is positive.
        $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [
                ['product_id' => null, 'quantity' => 1, 'description' => ''],
                ['product_id' => null, 'quantity' => 0, 'description' => 'Box'],
            ],
            'budget' => 0,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['lines.0.description', 'lines.1.quantity', 'budget']);

        // A product must exist and be visible to customers.
        $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [
                ['product_id' => 999999, 'quantity' => 1],
                ['product_id' => $hidden->id, 'quantity' => 1],
            ],
            'budget' => 100,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['lines.0.product_id', 'lines.1.product_id']);

        // An unknown type (#259 adds «طلب جملة» as `wholesale`).
        $this->postJson('/api/customers/special-orders', $this->multipart(['type' => 'gift']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['type']);

        $this->assertDatabaseCount('special_orders', 0);
    }

    public function test_a_guest_gets_401(): void
    {
        $this->postJson('/api/customers/special-orders', $this->multipart())
            ->assertStatus(401);

        $this->assertDatabaseCount('special_orders', 0);
    }

    public function test_each_custom_order_notifies_the_admin_alone_with_a_link_to_the_request(): void
    {
        [$user] = $this->createCustomer('custom-notify@example.com');
        $this->signInPortal($user);

        $first = $this->postJson('/api/customers/special-orders', $this->multipart())->assertCreated()->json('data.special_order.id');
        $second = $this->postJson('/api/customers/special-orders', $this->multipart())->assertCreated()->json('data.special_order.id');

        foreach ([$first, $second] as $id) {
            $this->assertDatabaseHas('system_notifications', [
                'audience' => 'admin',
                'store_id' => null,
                'title' => "طلب مخصص جديد \u{2066}#{$id}\u{2069}",
                'link' => '/admin/special-requests?request='.$id,
            ]);
        }
        $this->assertDatabaseCount('system_notifications', 2);
        $this->assertDatabaseMissing('system_notifications', ['audience' => 'online-manager']);
        $this->assertDatabaseMissing('system_notifications', ['audience' => 'store-manager']);
    }

    /**
     * A valid custom order with one «أخرى» line; `$overrides` replaces or adds fields.
     *
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function multipart(array $overrides = []): array
    {
        return array_merge([
            'type' => 'custom',
            'lines' => [['product_id' => null, 'quantity' => 1, 'description' => 'Custom handcrafted mirror frame']],
            'budget' => 250,
        ], $overrides);
    }

    private function catalogProduct(string $name = 'Mosaic Mirror', string $status = 'active'): Product
    {
        $store = Store::query()->first() ?? $this->createStoreManagerWithStore('catalog-manager@example.com')[2];
        $product = $this->createProduct($store, $name);
        $product->forceFill(['status' => $status])->save();

        return $product;
    }
}
