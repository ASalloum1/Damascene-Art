<?php

namespace Database\Seeders;

use App\Models\Store;
use Illuminate\Database\Seeder;

class E2ECustomerBranchesSeeder extends Seeder
{
    public function run(): void
    {
        // Keep the catalog fixtures intact but show only the approved Damascus pins.
        Store::whereIn('name', ['Damascene Art Downtown', 'Damascene Art Coast'])
            ->update(['lat' => null, 'lng' => null]);

        $branches = [
            [
                'name' => 'فرع الصالحية', 'phone' => '+963 900000001', 'landline' => '0112245001',
                'address' => 'دمشق، شارع الصالحية، قرب ساحة عرنوس',
                'description' => 'المدخل من جهة السوق، بجانب ممر المشاة.',
                'lat' => 33.5217, 'lng' => 36.2929, 'name_en' => 'Salihiyah Branch',
                'address_en' => 'Al Salihiyah Street, near Arnous Square, Damascus',
                'description_en' => 'Enter from the market side, beside the pedestrian entrance.',
            ],
            [
                'name' => 'فرع الحميدية', 'phone' => '+963 900000002',
                'address' => 'دمشق القديمة، سوق الحميدية',
                'description' => 'في آخر السوق باتجاه الجامع الأموي.',
                'lat' => 33.5116, 'lng' => 36.3041, 'closes' => '18:00',
            ],
            [
                'name' => 'فرع باب شرقي', 'phone' => '+963 900000003',
                'address' => 'دمشق القديمة، الشارع المستقيم',
                'description' => 'على يمينك بعد الدخول من باب شرقي.',
                'lat' => 33.5087, 'lng' => 36.3155, 'off' => [0], 'name_en' => 'Bab Sharqi Branch',
                'address_en' => 'Straight Street, Old Damascus',
                'description_en' => 'On your right as you enter through the Eastern Gate.',
            ],
            ['name' => 'فرع باب توما', 'phone' => '+963 900000004', 'address' => 'دمشق، باب توما'],
            ['name' => 'Old City Workshop', 'status' => 'disabled', 'lat' => 33.509, 'lng' => 36.31],
        ];
        foreach ($branches as $branch) {
            Store::updateOrCreate(['name' => $branch['name']], $branch + Store::DEFAULT_HOURS + [
                'kind' => 'physical', 'status' => 'active',
            ]);
        }
    }
}
