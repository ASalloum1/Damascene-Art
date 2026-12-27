<?php

namespace Tests\Feature\Demo;

use Database\Seeders\Demo\DemoFiles;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Tests\TestCase;

/** The files of the demo shop, beside its database (#420). */
class DemoFilesTest extends TestCase
{
    private string $folder;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        $this->folder = sys_get_temp_dir().'/damascene-files-'.bin2hex(random_bytes(6));
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->folder);
        File::deleteDirectory("{$this->folder}.building");
        parent::tearDown();
    }

    public function test_a_build_that_breaks_off_leaves_the_files_of_the_shop_before_it(): void
    {
        $files = new DemoFiles($this->folder);
        $files->collect(fn () => Storage::disk('public')->put('box.jpg', 'the first shop'));

        try {
            $files->collect(function (): void {
                Storage::disk('public')->put('box.jpg', 'half of the second');
                throw new RuntimeException('Somebody pressed Ctrl+C.');
            });
            $this->fail('The work should have broken off.');
        } catch (RuntimeException) {
            // Expected.
        }
        $files->publish();
        $this->assertSame('the first shop', Storage::disk('public')->get('box.jpg'));

        $files->collect(fn () => Storage::disk('public')->put('table.jpg', 'the third shop'));
        $this->assertSame(['table.jpg'], array_map(fn ($file): string => $file->getFilename(), File::allFiles("{$this->folder}/public")));
    }
}
