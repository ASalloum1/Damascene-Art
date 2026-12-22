<?php

namespace Database\Seeders;

use App\Models\Store;
use App\Services\backoffice\BackofficeService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Branch locations, opening hours and English text for the owner's comparison of «فروعنا» and the
 * store dialog (#363) with the approved prototype (285b31c3, BranchMapPrototypeSeeder there). The
 * Admin E2E stack runs it after OwnerPreviewAdminUsersStoresSeeder only when OWNER_PREVIEW_SEED=1
 * (frontend/Admin-panel/scripts/e2e-stack.js); E2E runs leave it out.
 *
 * The prototype's values go through BackofficeService::updateStore, the call the store dialog
 * makes. The catalog branches lose the coordinates CatalogSeeder gives them, as in the prototype,
 * so only Salihiyah, Hamidiyah and Bab Sharqi reach «فروعنا». Salihiyah and Bab Sharqi have a
 * landline (#368) and Hamidiyah has none, so both states of the contact lines show. The prototype
 * has no translation: Hamidiyah's name and address get a stored automatic translation of their
 * current Arabic, which only the translation job writes, and its description keeps the Arabic
 * fallback.
 */
class OwnerPreviewBranchMapSeeder extends Seeder
{
    /** Phone => the dialog's fields, as in the prototype's BranchMapPrototypeSeeder. */
    private const BRANCHES = [
        '+963 900000001' => [
            'name' => 'فرع الصالحية',
            'landline' => '0112245001',
            'address' => 'دمشق، شارع الصالحية، قرب ساحة عرنوس',
            'description' => 'المدخل من جهة السوق، بجانب ممر المشاة.',
            'visit' => [
                'lat' => 33.5217, 'lng' => 36.2929, 'name_en' => 'Salihiyah Branch',
                'address_en' => 'Al Salihiyah Street, near Arnous Square, Damascus',
                'description_en' => 'Enter from the market side, beside the pedestrian entrance.',
            ],
        ],
        '+963 900000002' => [
            'name' => 'فرع الحميدية',
            'address' => 'دمشق القديمة، سوق الحميدية',
            'description' => 'في آخر السوق باتجاه الجامع الأموي.',
            'visit' => ['lat' => 33.5116, 'lng' => 36.3041, 'closes' => '18:00'],
        ],
        '+963 900000003' => [
            'name' => 'فرع باب شرقي',
            'landline' => '0112245003',
            'address' => 'دمشق القديمة، الشارع المستقيم',
            'description' => 'على يمينك بعد الدخول من باب شرقي.',
            'visit' => [
                'lat' => 33.5087, 'lng' => 36.3155, 'off' => [0], 'name_en' => 'Bab Sharqi Branch',
                'address_en' => 'Straight Street, Old Damascus',
                'description_en' => 'On your right as you enter through the Eastern Gate.',
            ],
        ],
    ];

    /** Hamidiyah's automatic translations, by field. */
    private const TRANSLATED = [
        'name' => 'Al-Hamidiyah Branch',
        'address' => 'Al-Hamidiyah Souk, Old Damascus',
    ];

    public function __construct(private readonly BackofficeService $backoffice) {}

    public function run(): void
    {
        foreach (self::BRANCHES as $phone => $fields) {
            $this->backoffice->updateStore($this->branchId('phone', $phone), $fields);
        }
        $this->backoffice->updateStore($this->branchId('name', 'Old City Workshop'), ['visit' => ['lat' => 33.509, 'lng' => 36.31]]);
        foreach (['Damascene Art Downtown', 'Damascene Art Coast'] as $name) {
            $this->backoffice->updateStore($this->branchId('name', $name), ['visit' => ['lat' => null, 'lng' => null]]);
        }

        // After the last save: a change to the Arabic clears its translation.
        $hamidiyah = Store::query()->findOrFail($this->branchId('phone', '+963 900000002'));
        $values = [];
        foreach (self::TRANSLATED as $field => $english) {
            $values[$field.'_en_auto'] = $english;
            $values[$field.'_en_auto_source'] = $hamidiyah->getAttribute($field);
        }
        DB::table('stores')->where('id', $hamidiyah->id)->update($values);
    }

    private function branchId(string $column, string $value): int
    {
        return (int) Store::query()->where('kind', 'physical')->where($column, $value)->valueOrFail('id');
    }
}
