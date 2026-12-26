<?php

namespace Tests\Feature\Demo;

use Database\Seeders\Demo\ProductPhotos;
use Illuminate\Support\Facades\Storage;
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

    public function test_a_build_without_the_photos_says_which_are_missing_and_leaves_nothing_behind(): void
    {
        $this->app->offsetUnset(ProductPhotos::class);
        config(['demo.photos_path' => $this->folder.'/nowhere']);

        $this->artisan('demo:build', ['--database' => $this->path])
            ->expectsOutputToContain('blue-chest: the photo homepage-13/hero-window.png is not in '.$this->folder.'/nowhere.')
            ->assertFailed();

        $this->assertSame([], glob($this->folder.'/*'));
    }
}
