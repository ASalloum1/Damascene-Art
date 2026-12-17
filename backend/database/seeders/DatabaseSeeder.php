<?php

namespace Database\Seeders;

use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $this->call([
            UserRoleSeeder::class,
            CatalogSeeder::class,
            // Seeded orders price their coupon from the coupon definitions.
            CouponSeeder::class,
            CustomerActivitySeeder::class,
        ]);
    }
}
