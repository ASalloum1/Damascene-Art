<?php

namespace Tests\Feature\Demo;

use App\Services\shared\ProductImageGalleryService;
use Database\Seeders\Demo\Dice;
use Database\Seeders\Demo\ProductPhotos;
use Database\Seeders\Demo\ShopPlan;
use Tests\TestCase;

/** The demo shop's plan names what is missing before anything is built (#420). */
class ShopPlanTest extends TestCase
{
    private string $photos;

    protected function setUp(): void
    {
        parent::setUp();
        $this->photos = sys_get_temp_dir().'/damascene-photos-'.bin2hex(random_bytes(6));
        mkdir($this->photos.'/new', recursive: true);
        touch($this->photos.'/new/tray.png');
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->photos));
        parent::tearDown();
    }

    public function test_a_product_needs_its_photos_and_its_texts_and_nothing_else(): void
    {
        $this->assertSame([], $this->problemsWith([]));
    }

    public function test_it_names_the_missing_photo_or_text(): void
    {
        $this->assertSame(['new-tray: the photo new/lost.png is not in '.$this->photos.'.'], $this->problemsWith(['photos' => ['new/tray.png', 'new/lost.png']]));
        $this->assertSame(['new-tray: it has no photo.'], $this->problemsWith(['photos' => []]));
        $this->assertSame(['new-tray: details_en is empty.'], $this->problemsWith(['details_en' => ' ']));
        $this->assertSame(['new-tray: name is empty.', 'new-tray: the price is not a positive number.'], $this->problemsWith(['name' => null, 'price' => 0]));
        $this->assertSame(['new-tray: there is no category called carpets.'], $this->problemsWith(['category' => 'carpets']));
        $most = ProductImageGalleryService::MAX_IMAGES;
        $this->assertSame(['new-tray: it has '.($most + 1)." photos, and a gallery holds {$most}."], $this->problemsWith(['photos' => array_fill(0, $most + 1, 'new/tray.png')]));
    }

    public function test_an_english_name_is_one_the_product_form_accepts(): void
    {
        $this->assertSame(['new-tray: The English name takes Latin letters, digits 0-9 and simple punctuation only.'], $this->problemsWith(['name_en' => 'Tray with the word “love”']));
    }

    public function test_the_shops_own_plan_lacks_nothing_but_the_photos_and_writes_digits_0_to_9(): void
    {
        $this->assertSame([], ShopPlan::fromFile()->problems(new StandInPhotos($this->photos, $this->photos)));
        foreach (glob(database_path('demo/*.php')) as $file) {
            $this->assertDoesNotMatchRegularExpression('/[\x{0660}-\x{0669}\x{06F0}-\x{06F9}]/u', file_get_contents($file), basename($file));
        }
    }

    public function test_a_new_product_sells_everywhere_without_being_told_so(): void
    {
        $plan = $this->planWith([]);

        foreach (['hamidiyah', 'salihiyah', 'bab-sharqi', 'online'] as $place) {
            $this->assertGreaterThan(0, $plan->piecesPerCustomer('new-tray', $place, ['new-tray']));
        }
    }

    public function test_it_names_a_product_that_arrives_twice_or_is_not_in_the_plan(): void
    {
        $plan = require database_path('demo/shop.php');
        $plan['waves'] = [['days_ago' => 40, 'products' => ['octagon-box', 'lost-box']], ['days_ago' => 20, 'products' => ['octagon-box']]];

        $this->assertSame([
            'octagon-box: it arrives 2 times, and the plan has one product called so.',
            'lost-box: it arrives 1 times, and the plan has no product called so.',
        ], (new ShopPlan($plan))->problems(new StandInPhotos($this->photos, $this->photos)));
    }

    public function test_a_customer_takes_only_what_the_place_has(): void
    {
        $plan = $this->planWith(['price' => 20, 'sells' => ['hamidiyah' => 0]]);

        foreach (range(1, 20) as $customer) {
            $this->assertSame([], $plan->basket('hamidiyah', ['new-tray' => 5], new Dice("customer {$customer}")));
            $this->assertSame([], $plan->basket('salihiyah', ['new-tray' => 0], new Dice("customer {$customer}")));
            $this->assertSame(['new-tray' => 1], $plan->basket('salihiyah', ['new-tray' => 1], new Dice("customer {$customer}")));
        }
        $this->assertSame(['salihiyah', 'bab-sharqi'], $plan->branchesWith('new-tray'));
    }

    /** @return list<string> */
    private function problemsWith(array $changes): array
    {
        return $this->planWith($changes)->problems(new ProductPhotos($this->photos, $this->photos.'/cache'));
    }

    private function planWith(array $changes): ShopPlan
    {
        $plan = [...require database_path('demo/shop.php'), 'waves' => []];
        $plan['products'] = ['new-tray' => array_filter([
            'name' => 'صينية جديدة', 'name_en' => 'New tray', 'category' => 'shell-trays', 'price' => 70,
            'details' => 'وصف', 'details_en' => 'Description', 'photos' => ['new/tray.png'],
            ...$changes,
        ], fn ($value): bool => $value !== null)];

        return new ShopPlan($plan);
    }

    public function test_nobody_writes_about_a_product_before_it_came_to_the_shop(): void
    {
        $arrivals = ShopPlan::fromFile()->arrivals();
        $words = require database_path('demo/messages.php');
        $named = 0;
        foreach ([...$words['support'], ...$words['team']] as $conversation) {
            foreach ($conversation['messages'] as $message) {
                if (isset($message[3], $arrivals[$message[3]])) {
                    $named++;
                    $this->assertLessThan($arrivals[$message[3]], $message[0], $message[2]);
                }
            }
        }
        $this->assertGreaterThan(2, $named);
    }
}
