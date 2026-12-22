<?php

namespace Database\Seeders;

use App\Models\Customer;
use App\Models\Product;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\User;
use App\Support\ReviewAnalysis;
use Illuminate\Database\Seeder;

/**
 * Owner comparison previews only (OWNER_PREVIEW_SEED=1 in the store-manager stack): product
 * reviews and store ratings in every analysis state the #122 screens show, so the Admin and the
 * online manager can open each one. Stored results come from this seed, labelled as a preview
 * seed, never from a model. E2E runs leave it out.
 */
class OwnerPreviewReviewAnalysisSeeder extends Seeder
{
    private const MODEL_ID = 'preview-seed';

    private const MODEL_VERSION = 'preview-1';

    /** text, stars, moderation status, stored emotions (null keeps the review pending analysis) */
    private const PRODUCT_REVIEWS = [
        ['الصحن النحاسي وصل بحالة ممتازة والنقش أجمل من الصورة.', 5, 'published', ['joy' => 0.91]],
        ['كنت ناطر هالفانوس للعيد، بس وصل متأخر وما لحقت فيه.', 2, 'pending', ['sadness' => 0.78]],
        ['تالت مرة بطلب وبيوصل اللون غلط، وما حدا عم يرد علي!', 1, 'pending', ['anger' => 0.93, 'disgust' => 0.61]],
        ['خايف يكون الخشب ما بيتحمل الرطوبة، في كفالة؟', 3, 'pending', ['fear' => 0.67]],
        ['The inlay is glued badly and smells of cheap varnish.', 1, 'rejected', ['disgust' => 0.82]],
        ['ما توقعت أبداً إنو الصندوق فيه درج سري، مفاجأة حلوة!', 5, 'published', ['surprise' => 0.74, 'joy' => 0.69]],
        ['The lamp is 30 cm tall and takes an E14 bulb.', 4, 'published', []],
        ['I saved for months for this mirror and it arrived cracked.', 2, 'pending', ['sadness' => 0.81, 'anger' => 0.58]],
        ['Lovely gift, my mother adored the embroidered cushion.', 5, 'published', ['joy' => 0.88]],
        ['وصلت الطاولة اليوم، رح جربها وبكتب رأيي بعدين.', 4, 'pending', null],
        ['Beautiful mosaic tray, exactly as described.', 5, 'published', null],
        [null, 4, 'pending', null],
    ];

    private const STORE_RATINGS = [
        ['خدمة الزبائن ما ردت على رسائلي أسبوع كامل.', 1, 'pending', ['anger' => 0.86]],
        ['Fast delivery and very kind staff.', 5, 'published', ['joy' => 0.9]],
        ['طلبت هدية لعيد ميلاد أختي ووصلت بعد العيد، زعلت كتير.', 2, 'pending', ['sadness' => 0.76]],
        ['The parcel arrived a week early, I did not expect that at all!', 5, 'published', ['surprise' => 0.71, 'joy' => 0.64]],
        ['ما عرفت إذا طلبي انشحن ولا لا، قلقان عليه.', 3, 'pending', ['fear' => 0.63]],
        ['تم التسليم في الموعد المحدد.', 4, 'published', []],
        ['Rude courier, he threw the box at my door.', 1, 'rejected', ['disgust' => 0.7, 'anger' => 0.66]],
        ['التغليف كان مرتب والهدية وصلت سليمة.', 5, 'pending', null],
        [null, 2, 'pending', null],
    ];

    public function run(): void
    {
        $products = Product::query()->orderBy('id')->take(4)->get();
        $minutes = 0;

        foreach (self::PRODUCT_REVIEWS as $index => [$text, $stars, $status, $emotions]) {
            $review = RateFeedbackProduct::query()->create([
                'product_id' => $products[$index % $products->count()]->id,
                'customer_id' => $this->customer('product', $index)->id,
                'feedback' => $text,
                'rate' => $stars,
                'status' => $status,
                'submitted_at' => now()->subMinutes($minutes += 37),
            ]);
            $this->store($review, $emotions);
        }

        foreach (self::STORE_RATINGS as $index => [$text, $stars, $status, $emotions]) {
            $rating = RateFeedback::query()->create([
                'customer_id' => $this->customer('store', $index)->id,
                'feedback' => $text,
                'rate' => $stars,
                'status' => $status,
                'submitted_at' => now()->subMinutes($minutes += 41),
            ]);
            $this->store($rating, $emotions);
        }
    }

    private function customer(string $kind, int $index): Customer
    {
        $user = User::query()->updateOrCreate(['email' => "preview.{$kind}.{$index}@example.com"], [
            'first_name' => ['Rana', 'Omar', 'Lina', 'Sami', 'Huda', 'Karim', 'Dana'][$index % 7],
            'last_name' => 'Preview',
            'phone' => sprintf('09%08d', ($kind === 'store' ? 50000000 : 40000000) + $index),
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        return Customer::query()->firstOrCreate(['user_id' => $user->id]);
    }

    /** @param  array<string, float>|null  $emotions */
    private function store(RateFeedback|RateFeedbackProduct $review, ?array $emotions): void
    {
        if ($emotions === null || ! ReviewAnalysis::hasText($review)) {
            return;
        }

        $review->forceFill([
            'analysis_status' => ReviewAnalysis::ANALYSED,
            'analysis_emotions' => $emotions,
            'analysis_model_id' => self::MODEL_ID,
            'analysis_model_version' => self::MODEL_VERSION,
            'analysed_at' => now()->subMinutes(5),
        ])->save();
    }
}
