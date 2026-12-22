<?php

namespace Tests\Feature\Auth;

use App\Models\Customer;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** Only sign-up on the site waits for activation: every other account opens at once (#383, ADR 0055). */
class AccountsActiveAtOnceTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_accounts_from_before_the_migration_keep_signing_in(): void
    {
        $migration = require database_path('migrations/2026_12_22_000383_add_account_activation.php');
        $migration->down();
        $this->assertFalse(Schema::hasColumn('users', 'activated_at'));
        foreach (['customers', 'admin'] as $type) {
            $id = DB::table('users')->insertGetId([
                'first_name' => 'Old', 'last_name' => 'Account', 'email' => "old-{$type}@example.com",
                'password' => Hash::make('password123'), 'type' => $type, 'status' => 'active',
            ]);
            DB::table($type === 'admin' ? 'admins' : 'customers')->insert(['user_id' => $id]);
        }

        $migration->up();

        $this->signInPortal(User::whoseEmailIs('old-customers@example.com')->sole());
        $this->signInPortal(User::whoseEmailIs('old-admin@example.com')->sole());
    }

    public function test_a_customer_an_admin_creates_signs_in_at_once(): void
    {
        $this->signInPortal($this->createAdmin())->postJson('/api/admin/users', [
            'first_name' => 'Rana', 'last_name' => 'Ali', 'email' => 'rana@example.com', 'phone' => '0999000111',
            'password' => 'password123', 'password_confirmation' => 'password123', 'role' => 'customers', 'status' => 'active',
        ])->assertCreated();

        $this->signInPortal(User::whoseEmailIs('rana@example.com')->sole());
    }

    public function test_every_seeded_account_is_active_although_the_seeder_switches_model_events_off(): void
    {
        Storage::fake('public');
        $this->seed(DatabaseSeeder::class);

        $this->assertGreaterThan(0, Customer::query()->count());
        $this->assertSame([], User::query()->whereNull('activated_at')->pluck('email')->all());
    }
}
