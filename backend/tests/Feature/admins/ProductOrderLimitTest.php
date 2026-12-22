<?php

namespace Tests\Feature\admins;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductOrderLimitTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public static function roles(): array
    {
        return [['admin'], ['online-manager']];
    }

    #[DataProvider('roles')]
    public function test_direct_add_and_catalog_edits_validate_save_and_clear_an_optional_limit(string $role): void
    {
        config(['cart.max_quantity_per_order' => 4]);
        Storage::fake('public');
        $location = [];
        if ($role === 'admin') {
            $this->signInPortal($this->createAdmin());
            $location = ['store_id' => Store::where('system_key', 'central-warehouse')->sole()->id];
        } else {
            $user = User::create([
                'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'online@example.com',
                'password' => 'password123', 'type' => $role, 'status' => 'active',
            ]);
            $profile = StoreManager::create(['user_id' => $user->id, 'status' => 'active']);
            Store::where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);
            $this->signInPortal($user);
        }

        $key = 'max_quantity_per_order';
        $catalog = "/api/$role/products";
        $add = "/api/$role/product-requests/direct-add";
        $id = $this->post($add, $location + [
            'name' => 'Tray', 'details' => 'Copper', 'price' => 10, 'quantity' => 8, $key => '4',
            'images' => [UploadedFile::fake()->createWithContent('tray.png', base64_decode(
                'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII='
            ))],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request.resolved_product.id');
        $read = fn () => collect($this->getJson($catalog)->assertOk()->json('data.products'))->firstWhere('id', $id);
        $this->assertSame(4, $read()[$key]);
        $this->postJson($add, $location + ['product_id' => $id, 'quantity' => 1, $key => 2])
            ->assertUnprocessable()->assertJsonValidationErrors($key);
        config(['cart.max_quantity_per_order' => 2]);
        $this->putJson("$catalog/$id", ['price' => 11, $key => '4'])->assertOk()
            ->assertJsonPath("data.product.$key", 4);
        $this->putJson("$catalog/$id", [$key => 3])->assertUnprocessable()
            ->assertJsonValidationErrors($key)->assertJsonPath('global_order_limit', 2);
        foreach ([0, 5, 1.5, 'abc', true] as $invalid) {
            $this->putJson("$catalog/$id", [$key => $invalid])->assertUnprocessable()->assertJsonValidationErrors($key);
        }
        $this->putJson("$catalog/$id", [$key => 1])->assertOk()->assertJsonPath("data.product.$key", 1);
        $this->putJson("$catalog/$id", ['price' => 12])->assertOk();
        $this->assertSame(1, $read()[$key]);
        $this->putJson("$catalog/$id", [$key => ''])->assertOk();
        $this->assertNull($read()[$key]);
    }

    public function test_admin_product_endpoint_also_accepts_and_reads_the_limit(): void
    {
        $this->signInPortal($this->createAdmin());
        $id = $this->postJson('/api/admin/products', [
            'name' => 'Bowl', 'price' => 20, 'quantity' => 8, 'max_quantity_per_order' => 2,
        ])->assertCreated()->json('data.product.id');
        $this->getJson("/api/admin/products/$id")->assertOk()->assertJsonPath('data.product.max_quantity_per_order', 2);
    }
}
