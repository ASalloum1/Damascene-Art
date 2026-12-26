<?php

namespace Tests\Feature\customers;

use App\Models\Restoration;
use App\Models\User;
use App\Services\restorations\DamageMask;
use App\Support\AiPhoto;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\SendsRestorations;
use Tests\TestCase;

/** #414: one picture in preparation per customer, and some new ones a day (`services.mosaic.per_day`) in the store's time zone. */
class RestorationLimitsTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
        $this->withHeader('Accept-Language', 'ar');
    }

    public function test_the_list_shows_the_customers_own_pictures_newest_first_with_the_limits(): void
    {
        $this->signedInCustomer('other@example.com');
        $this->send()->assertStatus(202);
        $this->signedInCustomer();
        $first = $this->send()->assertStatus(202)->json('data.restoration.id');
        $this->finish('ready');
        $second = $this->send()->assertStatus(202)->json('data.restoration.id');

        $data = $this->getJson('/api/customers/restorations')->assertOk()->json('data');

        $this->assertSame([$second, $first], array_column($data['restorations'], 'id'));
        $this->assertSame($this->restoration($second), $data['restorations'][0]);
        $this->assertSame([
            'per_day' => $this->perDay(),
            'left_today' => $this->perDay() - 2,
            'max_bytes' => AiPhoto::MAX_KILOBYTES * 1024,
            'types' => ['image/jpeg', 'image/png', 'image/webp'],
            'max_painted_share_of_picture' => DamageMask::MAX_SHARE_OF_PICTURE,
            'large_damage_share' => config('services.mosaic.large_damage_share'),
        ], $data['limits']);
    }

    public function test_the_share_from_which_the_page_warns_is_one_setting(): void
    {
        config(['services.mosaic.large_damage_share' => 0.3]);
        $this->signedInCustomer();

        $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.large_damage_share', 0.3);
    }

    #[TestWith(['queued', 409])]
    #[TestWith(['processing', 409])]
    #[TestWith(['needs_corners', 202])]
    #[TestWith(['ready', 202])]
    #[TestWith(['rejected', 202])]
    #[TestWith(['failed', 202])]
    public function test_a_customer_has_one_picture_in_preparation(string $first, int $second): void
    {
        $this->signedInCustomer('other@example.com');
        $this->send()->assertStatus(202);
        $this->signedInCustomer();
        $this->send()->assertStatus(202);
        $this->finish($first);
        $files = count(Storage::disk('local')->allFiles());

        $answer = $this->send()->assertStatus($second);

        if ($second === 409) {
            $answer->assertExactJson(['error_code' => 'restoration_in_progress', 'message' => trans('restorations.restoration_in_progress', locale: 'ar')]);
            $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.left_today', $this->perDay() - 1);
            $this->assertCount($files, Storage::disk('local')->allFiles());
        }
    }

    public function test_one_new_picture_more_than_a_days_waits_for_tomorrow_in_the_stores_time_zone(): void
    {
        // 23:30 in Damascus; in UTC the day has three and a half hours left.
        $this->travelTo('2026-12-26 20:30:00');
        $this->signedInCustomer();
        foreach (range(1, $this->perDay()) as $number) {
            $this->send()->assertStatus(202);
            $this->finish('ready');
        }
        $files = count(Storage::disk('local')->allFiles());

        $this->withHeader('Accept-Language', 'en')->send()->assertStatus(429)
            ->assertExactJson(['error_code' => 'daily_limit_reached', 'message' => 'You have sent '.$this->perDay().' pictures today, the daily limit. You can send new ones tomorrow, or send this photo to the store as it is.']);
        $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.left_today', 0);
        $this->assertCount($files, Storage::disk('local')->allFiles());

        $this->signedInCustomer('other@example.com');
        $this->send()->assertStatus(202);
        $this->signInPortal(User::query()->where('email', 'customer@example.com')->sole());
        $this->travelTo('2026-12-26 21:05:00');
        $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.left_today', $this->perDay());
        $this->send()->assertStatus(202);
        $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.left_today', $this->perDay() - 1);
    }

    /** The store takes the photo and the painting all the same (POST restoration-requests), and only this sentence tells the customer. */
    #[TestWith(['ar', 'إلى المتجر'])]
    #[TestWith(['en', 'to the store'])]
    public function test_a_refusal_that_the_store_does_not_share_names_the_store(string $language, string $store): void
    {
        $this->withHeader('Accept-Language', $language);
        $this->signedInCustomer();
        $tooMuch = $this->send(mask: $this->mask(share: DamageMask::MAX_SHARE_OF_PICTURE + 0.02))->assertJsonPath('error_code', 'mask_covers_too_much')->json('message');
        config(['services.mosaic.per_day' => 0]);
        $tooMany = $this->send()->assertJsonPath('error_code', 'daily_limit_reached')->json('message');

        $this->assertStringContainsString($store, $tooMuch);
        $this->assertStringContainsString($store, $tooMany);
    }

    public function test_a_refused_picture_is_not_counted(): void
    {
        $this->signedInCustomer();
        $this->send(mask: $this->mask(share: 0))->assertStatus(422);

        $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.left_today', $this->perDay());
    }

    public function test_reading_pictures_has_a_limit_per_minute_too(): void
    {
        config(['services.mosaic.per_minute' => 3]);
        $this->signedInCustomer();
        foreach (range(1, 3) as $number) {
            $this->send(mask: $this->mask(share: 0))->assertStatus(422);
        }

        $this->send()->assertStatus(429)->assertJson(['error_code' => 'rate_limited', 'message' => trans('restorations.rate_limited', locale: 'ar')]);

        $this->signedInCustomer('other@example.com');
        $this->send()->assertStatus(202);
    }

    private function perDay(): int
    {
        return config('services.mosaic.per_day');
    }

    /** Moves the newest picture on without the engine. */
    private function finish(string $status): void
    {
        Restoration::query()->latest('id')->first()->update(['status' => $status]);
    }
}
