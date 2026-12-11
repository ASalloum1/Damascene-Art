<?php

namespace Tests\Feature\customers;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class StoreSpecialOrderTest extends TestCase
{
    use RefreshDatabase;

    /** An 8x8 PNG; the test environment has no GD, so UploadedFile::fake()->image() is unavailable. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    public function test_customer_can_create_special_order(): void
    {
        [$user, $customer] = $this->createCustomer();

        $this->signInPortal($user);

        $response = $this->postJson('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'variants' => 'Blue, Gold',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Special order created successfully.',
            ])
            ->assertJsonFragment([
                'customer_id' => $customer->id,
                'category' => 'Handmade Decor',
                'variants' => 'Blue, Gold',
                'pudget' => 250,
                'description' => 'Custom handcrafted mirror frame',
                'photo' => null,
            ]);

        $this->assertDatabaseHas('special_orders', [
            'customer_id' => $customer->id,
            'category' => 'Handmade Decor',
            'variants' => 'Blue, Gold',
            'pudget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => null,
        ]);
    }

    public function test_reference_image_is_stored_on_the_public_disk(): void
    {
        Storage::fake('public');
        [$user, $customer] = $this->createCustomer();

        $this->signInPortal($user);

        $response = $this->post('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'variants' => 'Blue, Gold',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => UploadedFile::fake()->createWithContent('reference.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json']);

        $response->assertCreated();

        $path = $response->json('data.special_order.photo');

        $this->assertIsString($path);
        $this->assertStringStartsWith('special-orders/', $path);
        Storage::disk('public')->assertExists($path);
        $this->assertDatabaseHas('special_orders', [
            'customer_id' => $customer->id,
            'photo' => $path,
        ]);
    }

    public function test_reference_image_rejects_non_image_files(): void
    {
        Storage::fake('public');
        [$user] = $this->createCustomer();

        $this->signInPortal($user);

        $this->post('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => UploadedFile::fake()->createWithContent('reference.pdf', '%PDF-1.4 not an image'),
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['photo']);

        $this->assertDatabaseCount('special_orders', 0);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_reference_image_must_be_an_uploaded_file_not_a_url(): void
    {
        [$user] = $this->createCustomer();

        $this->signInPortal($user);

        $this->postJson('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => 'https://example.com/reference.jpg',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['photo']);

        $this->assertDatabaseCount('special_orders', 0);
    }

    public function test_reference_image_accepts_files_up_to_ten_megabytes(): void
    {
        Storage::fake('public');
        [$user] = $this->createCustomer();

        $this->signInPortal($user);

        $this->post('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => UploadedFile::fake()
                ->createWithContent('reference.png', base64_decode(self::PNG_BASE64))
                ->size(10240),
        ], ['Accept' => 'application/json'])
            ->assertCreated();
    }

    public function test_reference_image_rejects_files_over_ten_megabytes(): void
    {
        Storage::fake('public');
        [$user] = $this->createCustomer();

        $this->signInPortal($user);

        $this->post('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => UploadedFile::fake()
                ->createWithContent('reference.png', base64_decode(self::PNG_BASE64))
                ->size(10241),
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['photo']);

        $this->assertDatabaseCount('special_orders', 0);
    }

    public function test_variants_are_optional(): void
    {
        [$user, $customer] = $this->createCustomer();

        $this->signInPortal($user);

        $this->postJson('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'variants' => '',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
        ])
            ->assertCreated()
            ->assertJsonPath('data.special_order.variants', null);

        $this->assertDatabaseHas('special_orders', [
            'customer_id' => $customer->id,
            'variants' => null,
        ]);
    }

    public function test_store_special_order_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'variants' => 'Blue, Gold',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
        ]);

        $response->assertStatus(401);
    }

    public function test_store_special_order_returns_validation_errors(): void
    {
        [$user] = $this->createCustomer();

        $this->signInPortal($user);

        $response = $this->postJson('/api/customers/special-orders', [
            'category' => '',
            'variants' => '',
            'budget' => -1,
            'description' => '',
        ]);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['category', 'pudget', 'description'])
            ->assertJsonMissingValidationErrors(['variants']);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(): array
    {
        $user = User::create([
            'first_name' => 'Special',
            'last_name' => 'Customer',
            'phone' => '0999666555',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $customer = Customer::create([
            'user_id' => $user->id,
        ]);

        return [$user, $customer];
    }
}
