<?php

namespace Tests\Feature\Demo;

use Database\Seeders\Demo\ProductPhotos;
use Illuminate\Support\Facades\Storage;
use PDO;
use Tests\TestCase;

/** Building the shop of the defense and putting it back (#420). */
class DemoShopCommandsTest extends TestCase
{
    private string $folder;

    private string $path;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        $this->folder = sys_get_temp_dir().'/damascene-demo-'.bin2hex(random_bytes(6));
        mkdir($this->folder);
        $this->path = $this->folder.'/demo.sqlite';
        $this->app->bind(ProductPhotos::class, fn (): StandInPhotos => new StandInPhotos($this->folder.'/photos', $this->folder.'/photos'));
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->folder));
        parent::tearDown();
    }

    public function test_a_reset_puts_the_shop_back_and_builds_it_again_on_a_later_day(): void
    {
        Storage::disk('public')->put('product-images/1/of-another-database.jpg', 'kept');
        $this->artisan('demo:build', ['--database' => $this->path, '--as-of' => '2026-12-26 18:00'])->assertSuccessful();
        $running = new PDO('sqlite:'.$this->path);
        $sales = $this->sales($running);
        $wishes = $running->query('SELECT COUNT(*) FROM wish_lists')->fetchColumn();
        $photo = $running->query('SELECT image_path FROM product_images ORDER BY id LIMIT 1')->fetchColumn();
        Storage::disk('public')->assertExists($photo);

        // What a rehearsal can do: sell, delete, and remove a photo of a product.
        $running->exec('DELETE FROM in_store_sale_items; DELETE FROM in_store_sales; DROP TABLE wish_lists');
        Storage::disk('public')->delete($photo);
        $this->artisan('demo:reset', ['--database' => $this->path, '--as-of' => '2026-12-26 21:00'])
            ->expectsOutputToContain('is back as it was built today')
            ->assertSuccessful();

        // The application that was open all along sees it.
        $this->assertSame($sales, $this->sales($running));
        $this->assertSame($wishes, $running->query('SELECT COUNT(*) FROM wish_lists')->fetchColumn());
        Storage::disk('public')->assertExists($photo);
        $this->assertSame('kept', Storage::disk('public')->get('product-images/1/of-another-database.jpg'));

        // 00:30 on the 27th in Damascus is still the 26th in UTC.
        $this->artisan('demo:reset', ['--database' => $this->path, '--as-of' => '2026-12-27 00:30'])
            ->expectsOutputToContain('was built again')
            ->assertSuccessful();
        $this->artisan('demo:reset', ['--database' => $this->path, '--as-of' => '2026-12-27 09:00'])
            ->expectsOutputToContain('is back as it was built today')
            ->assertSuccessful();
    }

    public function test_a_build_without_the_photos_says_which_are_missing_and_leaves_nothing_behind(): void
    {
        $this->app->offsetUnset(ProductPhotos::class);
        config(['demo.photos_path' => $this->folder.'/nowhere']);

        $this->artisan('demo:build', ['--database' => $this->path])
            ->expectsOutputToContain('blue-chest: the photo homepage-13/hero-window.png is not in '.$this->folder.'/nowhere.')
            ->assertFailed();

        $this->assertSame([], glob($this->folder.'/*'));
    }

    /** @return array<string, int> the number of sales of each day */
    private function sales(PDO $database): array
    {
        $sales = $database->query('SELECT date(confirmed_at), COUNT(*) FROM in_store_sales GROUP BY 1')->fetchAll(PDO::FETCH_KEY_PAIR);
        $this->assertGreaterThan(50, count($sales));

        return $sales;
    }
}
