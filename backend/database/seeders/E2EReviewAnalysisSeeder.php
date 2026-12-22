<?php

namespace Database\Seeders;

use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\User;
use App\Support\ReviewAnalysis;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;

/**
 * Stored emotion analysis for the staff review screens' E2E tests (#122, ADR 0033).
 * The E2E stacks hold no Jev key, so the server never analyses a review there; this
 * fixture gives a few seeded reviews one, labelled as the E2E fixture model, and adds
 * a stars-only store rating. The rest stay pending analysis.
 * This seeder is invoked only by the Admin-panel and store-manager E2E stacks.
 */
class E2EReviewAnalysisSeeder extends Seeder
{
    private const RESULTS = [
        // Catalog sample product reviews (CatalogSeeder).
        [RateFeedbackProduct::class, 'Elegant design with practical storage.', ['anger' => 0.91, 'disgust' => 0.58]],
        [RateFeedbackProduct::class, 'Customers love the engraved details.', ['joy' => 0.88, 'surprise' => 0.52]],
        [RateFeedbackProduct::class, 'Clean shapes and soft colors.', ['sadness' => 0.62]],
        [RateFeedbackProduct::class, 'Warm lighting and authentic style.', []],
        // Customer reviews (CustomerActivitySeeder).
        [RateFeedbackProduct::class, 'المرآة أجمل من الصور، والتغليف محكم ووصلت سليمة.', ['joy' => 0.94]],
        [RateFeedback::class, 'Very nice customer support.', ['joy' => 0.81]],
        [RateFeedback::class, 'Excellent quality and packaging.', ['surprise' => 0.55]],
    ];

    public function run(): void
    {
        foreach (self::RESULTS as [$model, $text, $emotions]) {
            /** @var Model $review */
            $review = $model::query()->where('feedback', $text)->firstOrFail();
            $review->forceFill([
                'analysis_status' => ReviewAnalysis::ANALYSED,
                'analysis_emotions' => $emotions,
                'analysis_model_id' => 'e2e-fixture-model',
                'analysis_model_version' => 'e2e-1',
                'analysed_at' => now()->subHour(),
            ])->save();
        }

        $user = User::query()->updateOrCreate(['email' => 'stars-only@example.com'], [
            'first_name' => 'Hadi',
            'last_name' => 'Nasser',
            'phone' => '0999777111',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);
        $customer = Customer::query()->firstOrCreate(['user_id' => $user->id]);
        RateFeedback::query()->updateOrCreate(['customer_id' => $customer->id], [
            'rate' => 3,
            'feedback' => null,
            'status' => 'pending',
            'submitted_at' => now(),
        ]);
    }
}
