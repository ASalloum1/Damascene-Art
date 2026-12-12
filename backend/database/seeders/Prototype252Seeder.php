<?php

namespace Database\Seeders;

use App\Models\Customer;
use App\Models\CustomerSceneEdit;
use App\Models\User;
use App\Services\shared\SceneGenerationService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;

/**
 * PROTOTYPE ONLY (#252, branch prototype/252-smart-services): saved scene generations for
 * the scene editor variants, so «توليداتي السابقة» shows its last 3 from the server. It gives
 * customer1@example.com four edits (the strip shows the newest three), each image a drawn
 * stand-in scene (prototype-252-scenes/, round 6) written to the public disk where generated
 * scenes live. No scene service is called. The prototype run command and the capture run call it after the usual
 * seeders when PROTOTYPE_252_SEED=1; nothing else does. Remove it with the prototype.
 */
class Prototype252Seeder extends Seeder
{
    private const EDITS = [
        ['wooden-box.jpg', 'ضع الصندوق على رف خشبي بجانب نافذة'],
        ['damascus-lantern.jpg', 'علّق الفانوس في ركن مجلس دمشقي مساءً'],
        ['ceramic-vase.jpg', 'ضع المزهرية على طاولة رخامية بإضاءة الصباح'],
        ['copper-tray.jpg', 'قدّم الصينية على مائدة عائلية مع فناجين قهوة'],
    ];

    public function run(): void
    {
        $user = User::query()->where('email', 'customer1@example.com')->firstOrFail();
        $customer = Customer::query()->where('user_id', $user->id)->firstOrFail();
        $disk = Storage::disk('public');

        foreach (self::EDITS as $index => [$file, $prompt]) {
            $path = SceneGenerationService::STORAGE_DIRECTORY.'/prototype-252-'.($index + 1).'.jpg';
            $disk->put($path, file_get_contents(__DIR__.'/prototype-252-scenes/'.$file));

            CustomerSceneEdit::query()->create([
                'customer_id' => $customer->id,
                'image_path' => $path,
                'prompt' => $prompt,
                'source_type' => 'upload',
                'used_in_order' => false,
            ]);
        }
    }
}
