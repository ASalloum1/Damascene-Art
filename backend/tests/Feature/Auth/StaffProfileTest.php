<?php

namespace Tests\Feature\Auth;

use App\Models\Store;
use App\Models\User;
use App\Services\customers\ProfilePhotoService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** «الملف الشخصي» of the three staff roles (#404): what they write, their photo and the devices they are signed in on. */
class StaffProfileTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PHOTO = '/api/staff/profile/photo';

    private const SESSIONS = '/api/staff/sessions';

    private const OTHERS = '/api/staff/sessions/others';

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

    #[TestWith(['admin', 'admin'])]
    #[TestWith(['store-manager', 'store-manager'])]
    #[TestWith(['online-manager', 'online-manager'])]
    public function test_a_photo_is_uploaded_replaced_and_removed(string $role, string $prefix): void
    {
        Storage::fake('public');
        $user = $this->staff($role);
        $this->signInPortal($user);
        $profile = fn (): array => $this->getJson("/api/{$prefix}/profile")->assertOk()->json('data.profile');
        $this->assertNull($profile()['profile_photo_url']);
        $this->assertSame(ProfilePhotoService::limits(), $profile()['profile_photo_limits']);

        $largest = UploadedFile::fake()->image('me.png', 400, 400)->size(ProfilePhotoService::MAX_KILOBYTES);
        $first = $this->post(self::PHOTO, ['photo' => $largest])->assertOk()->json('data.profile_photo_url');
        $this->assertStringStartsWith('/storage/profile-photos/', $first);
        $this->assertSame($first, $profile()['profile_photo_url']);
        // The answer of a saved form replaces the profile on the page, so it must not lose the photo.
        $this->putJson("/api/{$prefix}/profile", ['last_name' => 'الشامي'])->assertOk()->assertJsonPath('data.profile.profile_photo_url', $first);

        $second = $this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('new.jpg', 300, 300)])->assertOk()->json('data.profile_photo_url');
        Storage::disk('public')->assertMissing(Str::after($first, '/storage/'))->assertExists(Str::after($second, '/storage/'));

        $this->deleteJson(self::PHOTO)->assertOk()->assertJsonPath('data.profile_photo_url', null);
        Storage::disk('public')->assertMissing(Str::after($second, '/storage/'));
        $this->assertNull($profile()['profile_photo_url']);
    }

    public function test_a_file_that_is_no_photo_or_too_large_is_refused_and_the_old_photo_stays(): void
    {
        Storage::fake('public');
        $this->signInPortal($this->createAdmin());
        $kept = $this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('me.png')])->assertOk()->json('data.profile_photo_url');

        $this->post(self::PHOTO, ['photo' => UploadedFile::fake()->create('cv.pdf', 20, 'application/pdf')])->assertUnprocessable()->assertJsonValidationErrors('photo');
        $this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('big.png')->size(ProfilePhotoService::MAX_KILOBYTES + 1)])->assertUnprocessable();
        $this->post(self::PHOTO)->assertUnprocessable();

        $this->getJson('/api/admin/profile')->assertJsonPath('data.profile.profile_photo_url', $kept);
        Storage::disk('public')->assertExists(Str::after($kept, '/storage/'));
    }

    public function test_the_devices_name_the_browser_of_each_open_session_and_never_its_id(): void
    {
        [$manager] = $this->createStoreManagerWithStore('north@example.com', 'فرع الشمال');
        $this->withHeader('User-Agent', 'Desk browser')->signInPortal($manager);
        $this->travel(2)->hours();
        $this->withHeader('User-Agent', 'Phone browser')->signInPortal($manager);
        $this->row($manager, 'expired', ['expires_at' => now()->subMinute()]);
        $this->row($manager, 'before-the-new-password', ['auth_version' => $manager->fresh()->session_version + 1]);
        $this->row($this->createAdmin(), 'somebody-else');

        $answer = $this->getJson(self::SESSIONS)->assertOk();

        $sessions = $answer->json('data.sessions');
        $this->assertSame(['Phone browser', 'Desk browser'], array_column($sessions, 'user_agent'));
        $this->assertSame([true, false], array_column($sessions, 'current'));
        $this->assertSame(['current', 'user_agent', 'last_used_at'], array_keys($sessions[0]));
        $this->assertSame(now()->subHours(2)->startOfSecond()->toISOString(), $sessions[1]['last_used_at']);
        foreach (DB::table('sessions')->pluck('id') as $id) {
            $this->assertStringNotContainsString($id, $answer->getContent(), 'an id is what the cookie holds');
        }
    }

    public function test_the_other_devices_are_signed_out_and_this_one_stays(): void
    {
        [$manager] = $this->createStoreManagerWithStore('north@example.com', 'فرع الشمال');
        [$colleague] = $this->createStoreManagerWithStore('south@example.com', 'فرع الجنوب');
        $this->row($colleague, 'theirs');
        $this->row($manager, 'till');
        $this->row($manager, 'home');
        $phone = $manager->createToken('paired-phone', ['pos:scan']);
        $this->signInPortal($manager);

        $this->deleteJson(self::OTHERS)->assertOk()->assertJsonPath('data.ended', 2);

        $this->getJson(self::SESSIONS)->assertOk()->assertJsonCount(1, 'data.sessions')->assertJsonPath('data.sessions.0.current', true);
        $this->assertDatabaseHas('sessions', ['user_id' => $colleague->id]);
        $this->assertDatabaseHas('personal_access_tokens', ['id' => $phone->accessToken->id]);
        $this->deleteJson(self::OTHERS)->assertOk()->assertJsonPath('data.ended', 0);
    }

    public function test_only_staff_come_in(): void
    {
        $this->getJson(self::SESSIONS)->assertUnauthorized();
        [$customer] = $this->createCustomer('buyer@example.com');
        $this->signInPortal($customer);
        $this->getJson(self::SESSIONS)->assertUnauthorized();
        $this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('me.png')])->assertUnauthorized();
        $this->assertNull(DB::table('sessions')->where('user_id', $customer->id)->value('user_agent'), 'a customer sees no list, so nothing is kept');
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

    /** @param array<string, mixed> $values */
    private function row(User $user, string $id, array $values = []): void
    {
        DB::table('sessions')->insert($values + [
            'id' => $id, 'user_id' => $user->id, 'scope' => 'staff', 'auth_version' => $user->fresh()->session_version, 'payload' => '',
            'last_activity' => time(), 'expires_at' => now()->addHour(),
        ]);
    }
}
