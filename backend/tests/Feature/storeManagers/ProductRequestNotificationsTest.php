<?php

namespace Tests\Feature\storeManagers;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #375 (owner, 22 Dec 2026): a branch manager's product request rings the bell of the people who
 * review it, and pressing it opens the review page. The online manager reviews additions and
 * edits only, so a restock request reaches the admin alone.
 */
class ProductRequestNotificationsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    public function test_an_addition_and_an_edit_reach_the_admin_and_the_online_manager_with_a_link_to_the_review(): void
    {
        Storage::fake('local');
        Storage::fake('public');
        [$manager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'فرع باب توما');
        $admin = $this->createAdmin();
        $onlineManager = $this->createOnlineManager();
        $product = $this->createLegacyProduct($branch, 'صينية نحاس');

        $this->signInPortal($manager);
        $addition = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'مبخرة ياسمين',
            'details' => 'نحاس أصفر',
            'price' => 240,
            'quantity' => 3,
            'images' => [UploadedFile::fake()->createWithContent('holder.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request.id');
        $edit = $this->postJson('/api/store-manager/product-requests', [
            // The bell names the product as the review page does: by its current name.
            'type' => 'modification', 'product_id' => $product->id, 'name' => 'صينية منقوشة', 'price' => 95,
        ])->assertCreated()->json('data.request.id');

        foreach ([
            [$admin, '/api/admin/notifications', '/admin/products?tab=requests&request='],
            [$onlineManager, '/api/online-manager/notifications', '/store/products?tab=review-requests&request='],
        ] as [$reviewer, $feed, $link]) {
            $this->signInPortal($reviewer);
            $rows = collect($this->getJson($feed)->assertOk()->json('data.notifications'))->keyBy('link');
            $this->assertCount(2, $rows);
            // ADR 0039: names sit in isolates inside the plain text.
            $this->assertSame('طلب إضافة جديد', $rows[$link.$addition]['title']);
            $this->assertSame("طلب إضافة من \u{2068}فرع باب توما\u{2069}: \u{2068}مبخرة ياسمين\u{2069}.", $rows[$link.$addition]['description']);
            $this->assertSame('طلب تعديل جديد', $rows[$link.$edit]['title']);
            $this->assertSame(['key' => 'product_request', 'type' => 'modification', 'branch' => 'فرع باب توما', 'products' => ['صينية نحاس']], $rows[$link.$edit]['translation']);
            $this->assertFalse($rows[$link.$edit]['read']);
        }
    }

    public function test_a_branch_restock_request_reaches_the_admin_alone_and_the_online_managers_own_reaches_no_one(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Downtown');
        $onlineManager = $this->createOnlineManager();
        $items = [
            ['product_id' => $this->createLegacyProduct($branch, 'Copper Tray')->id, 'quantity' => 3],
            ['product_id' => $this->createLegacyProduct($branch, 'Mosaic Mirror')->id],
        ];

        $this->signInPortal($onlineManager);
        $this->postJson('/api/online-manager/product-requests/restock', ['items' => $items])->assertCreated();
        $this->assertSame(0, SystemNotification::query()->count());

        $this->signInPortal($manager);
        $restock = $this->postJson('/api/store-manager/product-requests', ['type' => 'restock', 'items' => $items])
            ->assertCreated()->json('data.request.id');
        $notification = SystemNotification::query()->sole();
        $this->assertSame('admin', $notification->audience);
        $this->assertSame('طلب تعبئة جديد', $notification->title);
        $this->assertSame('/admin/products?tab=requests&request='.$restock, $notification->link);
        $this->assertSame(['Copper Tray', 'Mosaic Mirror'], $notification->translation['products']);

        // A long request names its first three products and counts the rest.
        $long = array_map(fn (string $name): array => ['product_id' => $this->createLegacyProduct($branch, $name)->id], ['Lamp', 'Bowl', 'Vase', 'Box', 'Fan']);
        $this->postJson('/api/store-manager/product-requests', ['type' => 'restock', 'items' => $long])->assertCreated();
        $description = SystemNotification::query()->latest('id')->first()->description;
        $this->assertStringContainsString("\u{2068}Vase\u{2069} (+2).", $description);
        $this->assertStringNotContainsString('Box', $description);
    }

    public function test_a_refused_request_rings_no_bell(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $this->post('/api/store-manager/product-requests', [
            'type' => 'addition', 'name' => 'مبخرة', 'details' => 'نحاس', 'price' => 240, 'quantity' => 3,
        ], ['Accept' => 'application/json'])->assertStatus(422);
        $this->assertSame(0, SystemNotification::query()->count());
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'online@example.com',
            'password' => 'password123', 'type' => 'online-manager', 'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
