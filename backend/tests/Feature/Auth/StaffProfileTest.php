<?php

namespace Tests\Feature\Auth;

use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** «الملف الشخصي» of the three staff roles (#404): what they write. */
class StaffProfileTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    #[TestWith(['admin', 'admin'])]
    #[TestWith(['store-manager', 'store-manager'])]
    #[TestWith(['online-manager', 'online-manager'])]
    public function test_a_phone_and_an_address_can_be_emptied_again(string $role, string $prefix): void
    {
        $user = $this->staff($role);
        $user->forceFill(['phone' => '0944000111', 'address' => 'دمشق القديمة'])->save();
        $this->signInPortal($user);

        $this->putJson("/api/{$prefix}/profile", ['phone' => null, 'address' => null])->assertOk()
            ->assertJsonPath('data.profile.phone', null)
            ->assertJsonPath('data.profile.address', null)
            ->assertJsonPath('data.profile.first_name', $user->first_name);
        $this->assertNull($user->fresh()->phone);

        // What is not sent stays as it was.
        $user->fresh()->forceFill(['phone' => '0944000111'])->save();
        $this->putJson("/api/{$prefix}/profile", ['last_name' => 'الشامي'])->assertOk()->assertJsonPath('data.profile.phone', '0944000111');
    }

    private function staff(string $role): User
    {
        if ($role === 'admin') {
            return $this->createAdmin();
        }
        if ($role === 'store-manager') {
            return $this->createStoreManagerWithStore('manager@example.com', 'المتجر')[0];
        }
        $user = User::factory()->create(['type' => 'online-manager', 'status' => 'active', 'password' => 'password123']);
        $manager = $user->storeManager()->create(['status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $manager->id]);

        return $user;
    }
}
