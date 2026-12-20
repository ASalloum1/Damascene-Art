<?php

namespace Database\Seeders;

use App\Models\Store;
use App\Support\BranchMapPrototype;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Schema;

class BranchMapPrototypeSeeder extends Seeder
{
    public function run(): void
    {
        abort_unless(BranchMapPrototype::enabled(), 403);
        Schema::table('stores', fn (Blueprint $table) => $table->json('visit')->nullable());
        $hours = ['opens' => '10:00', 'closes' => '22:00', 'off' => [5]];
        Store::where('kind', 'physical')->update(['visit' => json_encode($hours)]);
        $places = [
            '0112230001' => ['فرع الصالحية', 'دمشق، شارع الصالحية، قرب ساحة عرنوس', 'المدخل من جهة السوق، بجانب ممر المشاة.', [
                'lat' => 33.5217, 'lng' => 36.2929, 'name_en' => 'Salihiyah Branch',
                'address_en' => 'Al Salihiyah Street, near Arnous Square, Damascus',
                'description_en' => 'Enter from the market side, beside the pedestrian entrance.',
            ]],
            '0112230002' => ['فرع الحميدية', 'دمشق القديمة، سوق الحميدية', 'في آخر السوق باتجاه الجامع الأموي.', [
                'lat' => 33.5116, 'lng' => 36.3041, 'closes' => '18:00',
            ]],
            '0112230003' => ['فرع باب شرقي', 'دمشق القديمة، الشارع المستقيم', 'على يمينك بعد الدخول من باب شرقي.', [
                'lat' => 33.5087, 'lng' => 36.3155, 'off' => [0], 'name_en' => 'Bab Sharqi Branch',
                'address_en' => 'Straight Street, Old Damascus', 'description_en' => 'On your right as you enter through the Eastern Gate.',
            ]],
        ];
        foreach ($places as $phone => [$name, $address, $description, $location]) {
            Store::where('phone', $phone)->firstOrFail()->forceFill([
                'name' => $name, 'address' => $address, 'description' => $description,
                'visit' => json_encode($location + $hours),
            ])->save();
        }
        Store::where('name', 'Old City Workshop')->update(['visit' => json_encode(['lat' => 33.509, 'lng' => 36.31] + $hours)]);
    }
}
