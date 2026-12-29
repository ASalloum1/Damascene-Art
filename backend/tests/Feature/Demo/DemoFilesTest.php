<?php

namespace Tests\Feature\Demo;

use App\Services\shared\SmallProductPhotos;
use Database\Seeders\Demo\CannotBuild;
use Database\Seeders\Demo\DemoFiles;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Mockery;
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

    public function test_a_folder_that_no_build_made_is_never_emptied(): void
    {
        foreach ([$this->folder, "{$this->folder}.building"] as $theirs) {
            File::ensureDirectoryExists($theirs);
            file_put_contents("{$theirs}/letter.txt", 'mine');
            try {
                (new DemoFiles($this->folder))->collect(fn () => null);
                $this->fail("{$theirs} was taken for a folder of the demo shop.");
            } catch (CannotBuild) {
                $this->assertSame('mine', file_get_contents("{$theirs}/letter.txt"));
            }
            File::deleteDirectory($theirs);
        }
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

    /**
     * Two builds draw the same names, so another order of the products gives a photo the path of another one (#402). The
     * web server hands out a small copy that is there and asks nobody whose it is.
     */
    public function test_a_photo_that_takes_the_place_of_another_does_not_keep_its_small_copies(): void
    {
        $disk = Storage::disk('public');
        $files = new DemoFiles($this->folder);
        $files->collect(fn () => Storage::disk('public')->put('product-images/1/photo.jpg', $this->picture(0x0000FF)));
        $files->publish();
        foreach (SmallProductPhotos::of('product-images/1/photo.jpg') as $copy) {
            $this->get("/storage/{$copy}")->assertOk();
        }
        $disk->put('product-images/1/other-480.webp', 'the copy of a photo from another database');

        $files->collect(fn () => Storage::disk('public')->put('product-images/1/photo.jpg', $this->picture(0xFF0000)));
        $files->publish();

        $this->assertSame(['product-images/1/other-480.webp', 'product-images/1/photo.jpg'], $disk->allFiles());
        $this->get('/storage/product-images/1/photo-480.webp')->assertOk();
        $small = imagecreatefromstring($disk->get('product-images/1/photo-480.webp'));
        $this->assertGreaterThan(200, imagecolorsforindex($small, imagecolorat($small, 5, 5))['red']);
    }

    public function test_putting_the_shop_back_removes_only_the_small_copies_older_than_their_photo(): void
    {
        $disk = Storage::disk('public');
        $files = new DemoFiles($this->folder);
        $files->collect(fn () => Storage::disk('public')->put('product-images/1/photo.jpg', $this->picture(0x0000FF)));
        $files->publish();
        [$old, $new] = SmallProductPhotos::of('product-images/1/photo.jpg');
        $disk->put($old, 'made from the photo that stood here before');
        touch($disk->path($old), time() - 60);
        $disk->put($new, 'made from this photo');

        $files->publish();

        $this->assertSame([$new, 'product-images/1/photo.jpg'], $disk->allFiles());
    }

    public function test_a_failed_write_cannot_pass_as_a_published_shop(): void
    {
        $files = new DemoFiles($this->folder);
        $files->collect(fn () => Storage::disk('public')->put('box.jpg', 'new'));
        $disk = Mockery::mock(Storage::disk('public'));
        $disk->shouldReceive('writeStream')->once()->andReturn(false);
        Storage::set('public', $disk);

        $this->expectException(CannotBuild::class);
        $files->publish();
    }

    public function test_a_failed_deletion_leaves_the_original_in_place_for_another_attempt(): void
    {
        $path = 'product-images/1/photo.jpg';
        [$copy] = SmallProductPhotos::of($path);
        $files = new DemoFiles($this->folder);
        $files->collect(fn () => Storage::disk('public')->put($path, 'new'));
        $disk = Storage::disk('public');
        $disk->put($path, 'old');
        $disk->put($copy, 'old copy');
        $failed = Mockery::mock($disk);
        $failed->shouldReceive('delete')->with([$copy])->once()->andReturn(false);
        Storage::set('public', $failed);

        try {
            $files->publish();
            $this->fail('The demo still has the old thumbnail.');
        } catch (CannotBuild) {
            $this->assertSame('old', $disk->get($path));
        } finally {
            Storage::set('public', $disk);
        }

        $files->publish();
        $disk->assertMissing($copy);
        $this->assertSame('new', $disk->get($path));
    }

    private function picture(int $colour): string
    {
        $picture = imagecreatetruecolor(800, 600);
        imagefill($picture, 0, 0, $colour);
        ob_start();
        imagejpeg($picture);

        return ob_get_clean();
    }
}
