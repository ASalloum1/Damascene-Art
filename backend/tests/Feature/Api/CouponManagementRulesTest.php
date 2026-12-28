<?php

namespace Tests\Feature\Api;

use App\Models\Cart;
use App\Models\Coupon;
use App\Models\InStoreSale;
use App\Models\SpecialCoupon;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class CouponManagementRulesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /**
     * @return array<string, array{0: string}>
     */
    public static function couponManagers(): array
    {
        return [
            'admin' => ['admin'],
            'online manager' => ['online-manager'],
        ];
    }

    #[DataProvider('couponManagers')]
    public function test_a_coupon_code_belongs_to_one_coupon_across_public_and_vip(string $prefix): void
    {
        [, $customer] = $this->createCustomer('vip-code@example.com');
        $this->signInPortal($this->couponManager($prefix));

        $this->postJson("/api/{$prefix}/coupons", $this->publicCoupon('SHARED10'))->assertCreated();
        $this->postJson("/api/{$prefix}/coupons", $this->vipCoupon('shared10', $customer->id))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code');

        $this->postJson("/api/{$prefix}/coupons", $this->vipCoupon('VIPONLY', $customer->id))->assertCreated();
        $this->postJson("/api/{$prefix}/coupons", $this->publicCoupon('VIPONLY'))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code');
        $this->postJson("/api/{$prefix}/coupons", $this->vipCoupon('VIPONLY', $customer->id))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code');

        $this->getJson("/api/{$prefix}/coupons")->assertOk()->assertJsonCount(2, 'data.coupons');
    }

    #[DataProvider('couponManagers')]
    public function test_editing_a_coupon_rejects_another_coupons_code_but_keeps_its_own(string $prefix): void
    {
        [, $customer] = $this->createCustomer('vip-edit@example.com');
        $this->signInPortal($this->couponManager($prefix));

        $publicId = $this->postJson("/api/{$prefix}/coupons", $this->publicCoupon('SPRING5'))->json('data.coupon.id');
        $vipId = $this->postJson("/api/{$prefix}/coupons", $this->vipCoupon('GOLD20', $customer->id))->json('data.coupon.id');

        $this->putJson("/api/{$prefix}/coupons/public/{$publicId}", ['code' => 'gold20'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code');
        $this->putJson("/api/{$prefix}/coupons/vip/{$vipId}", ['code' => 'SPRING5'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code');

        $this->putJson("/api/{$prefix}/coupons/public/{$publicId}", ['code' => 'SPRING5', 'name' => 'Spring sale'])
            ->assertOk()
            ->assertJsonPath('data.coupon.name', 'Spring sale');
        $this->putJson("/api/{$prefix}/coupons/vip/{$vipId}", ['code' => 'gold20', 'value' => 25])
            ->assertOk()
            ->assertJsonPath('data.coupon.code', 'GOLD20')
            ->assertJsonPath('data.coupon.value', 25);
    }

    #[DataProvider('couponManagers')]
    public function test_a_coupon_code_is_3_to_20_letters_digits_underscores_or_hyphens(string $prefix): void
    {
        $this->signInPortal($this->couponManager($prefix));

        foreach (['AB', str_repeat('A', 21), 'GOLD 20', 'عيد20'] as $code) {
            $this->postJson("/api/{$prefix}/coupons", $this->publicCoupon($code))
                ->assertUnprocessable()
                ->assertJsonValidationErrors('code');
        }

        $couponId = $this->postJson("/api/{$prefix}/coupons", $this->publicCoupon('EID_2026-A'))
            ->assertCreated()
            ->json('data.coupon.id');
        $this->putJson("/api/{$prefix}/coupons/public/{$couponId}", ['code' => 'EID 2026'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code');
        $this->putJson("/api/{$prefix}/coupons/public/{$couponId}", ['code' => str_repeat('B', 20)])
            ->assertOk();
    }

    #[DataProvider('couponManagers')]
    public function test_a_coupon_discount_is_positive_and_a_percentage_is_from_1_to_100(string $prefix): void
    {
        $this->signInPortal($this->couponManager($prefix));

        $this->postJson("/api/{$prefix}/coupons", [...$this->publicCoupon('TOOMUCH'), 'value' => 150])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('value');
        $this->postJson("/api/{$prefix}/coupons", [...$this->publicCoupon('NOTHING'), 'type' => 'fixed', 'value' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('value');

        $this->postJson("/api/{$prefix}/coupons", [...$this->publicCoupon('LESSTHAN1'), 'value' => 0.5])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('value');

        $couponId = $this->postJson("/api/{$prefix}/coupons", $this->publicCoupon('HALF50'))->json('data.coupon.id');

        $this->putJson("/api/{$prefix}/coupons/public/{$couponId}", ['value' => 101])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('value');
        $this->putJson("/api/{$prefix}/coupons/public/{$couponId}", ['type' => 'fixed', 'value' => 101])
            ->assertOk()
            ->assertJsonPath('data.coupon.value', 101);
        $this->putJson("/api/{$prefix}/coupons/public/{$couponId}", ['type' => 'percentage'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('value');
        $this->putJson("/api/{$prefix}/coupons/public/{$couponId}", ['type' => 'percentage', 'value' => 40])
            ->assertOk()
            ->assertJsonPath('data.coupon.type', 'percentage');
    }

    #[DataProvider('couponManagers')]
    public function test_a_vip_coupon_names_exactly_one_customer(string $prefix): void
    {
        [, $first] = $this->createCustomer('vip-first@example.com');
        [, $second] = $this->createCustomer('vip-second@example.com');
        $this->signInPortal($this->couponManager($prefix));

        $this->postJson("/api/{$prefix}/coupons", [...$this->vipCoupon('NOBODY', $first->id), 'customer_ids' => []])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('customer_ids');
        $this->postJson("/api/{$prefix}/coupons", [...$this->vipCoupon('TWOFOLK', $first->id), 'customer_ids' => [$first->id, $second->id]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('customer_ids');

        $vipId = $this->postJson("/api/{$prefix}/coupons", $this->vipCoupon('ONEFOLK', $first->id))->json('data.coupon.id');

        $this->putJson("/api/{$prefix}/coupons/vip/{$vipId}", ['customer_ids' => [$first->id, $second->id]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('customer_ids');
        $this->putJson("/api/{$prefix}/coupons/vip/{$vipId}", ['customer_ids' => [$second->id]])
            ->assertOk()
            ->assertJsonPath('data.coupon.customer_ids', [$second->id]);
    }

    #[DataProvider('couponManagers')]
    public function test_a_coupon_says_how_often_it_was_used_and_what_it_took_off(string $prefix): void
    {
        [, $customer] = $this->createCustomer('coupon-use@example.com');
        [, , $store] = $this->createStoreManagerWithStore();
        $manager = $this->couponManager($prefix);
        $order = fn (string $code, string $status, float $before, float $after, ?string $at = null): Cart => Cart::query()->create([
            'customer_id' => $customer->id, 'status' => $status, 'order_number' => 'ORD-'.uniqid(), 'coupon_name' => $code,
            'total_price_before_coupon' => $before, 'total_price_after_coupon' => $after, 'placed_at' => $at ?? now(),
        ]);
        $public = Coupon::query()->create(['name' => 'Spring', 'code' => 'SPRING10', 'type' => 'percentage', 'value' => 10, 'is_active' => true]);
        $unused = Coupon::query()->create(['name' => 'Unused', 'code' => 'UNUSED', 'type' => 'fixed', 'value' => 5, 'is_active' => true]);
        $vip = SpecialCoupon::query()->create(['name' => 'Gold', 'code' => 'GOLD20', 'type' => 'fixed', 'value' => 20, 'customer_id' => $customer->id, 'is_active' => true]);

        $order('spring10', 'completed', 100, 90);
        $order('SPRING10', 'pending', 50.5, 45.45);
        $order('GOLD20', 'shipped', 80, 60);
        // No sale: a basket, a cancelled and a refused order. The last one was placed before this coupon existed.
        $order('SPRING10', 'cart', 70, 63);
        $order('SPRING10', 'cancelled', 70, 63);
        $order('SPRING10', 'refused', 70, 63);
        $order('SPRING10', 'completed', 70, 63, '2020-01-01 10:00:00');
        // A sale in a branch keeps the coupon, also after its code changed.
        InStoreSale::query()->create([
            'store_id' => $store->id, 'confirmed_by_user_id' => $manager->id, 'confirmation_key' => 'coupon-use', 'request_fingerprint' => 'coupon-use',
            'subtotal' => 200, 'total' => 180, 'confirmed_at' => now(), 'coupon_id' => $public->id, 'coupon_code' => 'OLDCODE', 'coupon_discount' => 20,
        ]);

        $this->signInPortal($manager);
        $listed = collect($this->getJson("/api/{$prefix}/coupons")->assertOk()->json('data.coupons'))
            ->mapWithKeys(fn (array $coupon): array => [$coupon['code'] => [$coupon['uses'], round($coupon['discount_given'], 2)]])->all();
        $this->assertEquals(['SPRING10' => [3, 35.05], 'UNUSED' => [0, 0], 'GOLD20' => [1, 20]], $listed);

        // The answer to a change says the same.
        $this->putJson("/api/{$prefix}/coupons/public/{$public->id}", ['is_active' => false])->assertOk()->assertJsonPath('data.coupon.uses', 3);
        $this->putJson("/api/{$prefix}/coupons/public/{$unused->id}", ['is_active' => false])->assertOk()->assertJsonPath('data.coupon.uses', 0);
        $this->putJson("/api/{$prefix}/coupons/vip/{$vip->id}", ['is_active' => false])->assertOk()->assertJsonPath('data.coupon.uses', 1);
    }

    public function test_coupon_managers_list_active_customers_for_vip_coupons_and_branch_managers_cannot(): void
    {
        [, $active] = $this->createCustomer('vip-active@example.com');
        [$suspendedUser] = $this->createCustomer('vip-suspended@example.com');
        $suspendedUser->forceFill(['status' => 'suspended'])->save();
        [$branchManager] = $this->createStoreManagerWithStore();

        foreach (['admin' => $this->createAdmin('coupon-admin@example.com'), 'online-manager' => $this->createOnlineManager()] as $prefix => $manager) {
            $this->signInPortal($manager);

            $this->getJson("/api/{$prefix}/coupons/customers")
                ->assertOk()
                ->assertExactJson([
                    'message' => 'Customers retrieved successfully.',
                    'data' => ['customers' => [[
                        'id' => $active->id,
                        'name' => 'Rama Ali',
                        'email' => 'vip-active@example.com',
                    ]]],
                ]);
        }

        $this->signInPortal($branchManager);
        $this->getJson('/api/admin/coupons/customers')->assertForbidden();
        $this->getJson('/api/online-manager/coupons/customers')->assertForbidden();
    }

    private function couponManager(string $prefix): User
    {
        return $prefix === 'admin'
            ? $this->createAdmin('coupon-admin@example.com')
            : $this->createOnlineManager();
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'coupon-online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    /**
     * @return array<string, mixed>
     */
    private function publicCoupon(string $code): array
    {
        return [
            'name' => 'Public '.$code,
            'code' => $code,
            'type' => 'percentage',
            'value' => 50,
            'audience' => 'public',
            'is_active' => true,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function vipCoupon(string $code, int $customerId): array
    {
        return [
            'name' => 'VIP '.$code,
            'code' => $code,
            'type' => 'fixed',
            'value' => 20,
            'audience' => 'vip',
            'customer_ids' => [$customerId],
            'is_active' => true,
        ];
    }
}
