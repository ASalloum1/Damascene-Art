<?php

namespace Tests\Feature\Demo;

use Tests\TestCase;

/** What a build needs before it starts (#420). DemoShopStoryTest builds the shop itself. */
class DemoShopCommandsTest extends TestCase
{
    private string $folder;

    private string $path;

    protected function setUp(): void
    {
        parent::setUp();
        $this->folder = sys_get_temp_dir().'/damascene-demo-'.bin2hex(random_bytes(6));
        mkdir($this->folder);
        $this->path = $this->folder.'/demo.sqlite';
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->folder));
        parent::tearDown();
    }

    public function test_a_build_without_the_photos_says_which_are_missing_and_leaves_nothing_behind(): void
    {
        config(['demo.photos_path' => $this->folder.'/nowhere']);

        $this->artisan('demo:build', ['--database' => $this->path])
            ->expectsOutputToContain('blue-chest: the photo homepage-13/hero-window.png is not in '.$this->folder.'/nowhere.')
            ->assertFailed();

        $this->assertSame([], glob($this->folder.'/*'));
    }
}
