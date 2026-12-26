<?php

namespace Tests\Feature\Demo;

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
        $this->assertSame(['new-tray: the photo new/lost.png is not in '.$this->photos.'.'], $this->problemsWith(['photos' => ['new/tray.png', ['file' => 'new/lost.png', 'square' => 'left']]]));
        $this->assertSame(['new-tray: it has no photo.'], $this->problemsWith(['photos' => []]));
        $this->assertSame(['new-tray: details_en is empty.'], $this->problemsWith(['details_en' => ' ']));
        $this->assertSame(['new-tray: name is empty.', 'new-tray: the price is not a positive number.'], $this->problemsWith(['name' => null, 'price' => 0]));
        $this->assertSame(['new-tray: there is no category called carpets.'], $this->problemsWith(['category' => 'carpets']));
        $this->assertSame(['new-tray: it has 6 photos, and a gallery holds 5.'], $this->problemsWith(['photos' => array_fill(0, 6, 'new/tray.png')]));
    }

    public function test_a_new_product_sells_everywhere_without_being_told_so(): void
    {
        $plan = $this->planWith([]);

        $this->assertGreaterThan(0, $plan->monthlyDemand('new-tray', 'hamidiyah', 0));
        $this->assertGreaterThan(0, $plan->monthlyDemand('new-tray', 'online', 3));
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
        $plan = require database_path('demo/shop.php');
        $plan['products'] = ['new-tray' => array_filter([
            'name' => 'صينية جديدة', 'name_en' => 'New tray', 'category' => 'shell-trays', 'price' => 70,
            'details' => 'وصف', 'details_en' => 'Description', 'photos' => ['new/tray.png'],
            ...$changes,
        ], fn ($value): bool => $value !== null)];

        return new ShopPlan($plan);
    }
}
