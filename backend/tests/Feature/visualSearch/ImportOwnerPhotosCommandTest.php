<?php

namespace Tests\Feature\visualSearch;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\StoreStockBalance;
use App\Services\backoffice\ImageMagickPhotoShrinker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ImportOwnerPhotosCommandTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    public const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDsKKKK+PPeP//Z';

    private const WEBP = 'UklGRjYAAABXRUJQVlA4ICoAAACQAQCdASoIAAgAAUAmJaACdLoAA5gA/u7p3/5sD8g/f72s/w5U+nbYAAA=';

    private string $root;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        $this->createAdmin();
        $this->root = sys_get_temp_dir().'/owner-photos-'.bin2hex(random_bytes(6));
        File::ensureDirectoryExists($this->root);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    public function test_category_folders_become_products_with_galleries_queued_for_indexing(): void
    {
        $this->putPhoto('علب محارم/علبة محارم 1/IMG_2.JPG', self::JPEG);
        $this->putPhoto('علب محارم/علبة محارم 1/IMG_10.jpeg', self::JPEG);
        $this->putPhoto('علب محارم/علبة محارم 1/IMG_1.png', self::PNG);
        $this->putPhoto('علب محارم/علبة محارم 1/.DS_Store', 'finder metadata');
        $this->putPhoto('علب محارم/loose_b.WEBP', self::WEBP);
        $this->putPhoto('علب محارم/loose_a.jpg', self::JPEG);
        $this->putPhoto('علب محارم/notes.txt', 'not a photo');
        $this->putPhoto('علب محارم/.DS_Store', 'finder metadata');
        foreach (range(1, 6) as $index) {
            $this->putPhoto("مرايا/مراية صدف 1/photo-{$index}.png", self::PNG);
        }

        $this->artisan('products:import-owner-photos', ['directory' => $this->root, '--price' => 80, '--quantity' => 3])
            ->expectsOutputToContain('notes.txt')
            ->expectsOutputToContain('photo-6.png')
            ->assertExitCode(0);

        $box = $this->product('علبة محارم 1');
        $this->assertSame('علب محارم', $box->category->name);
        // Catalog-wide categories, and the quantity stays legacy stock so the
        // live round can buy it online (ADR 0043): no location is inferred.
        $this->assertNull($box->category->store_id);
        $this->assertSame(80.0, (float) $box->new_price);
        $this->assertSame(3, (int) $box->amount);
        $this->assertSame(0, StoreStockBalance::query()->where('product_id', $box->id)->count());
        $this->assertTrue($box->isCustomerVisible());
        $this->assertSame(
            ['IMG_1.png', 'IMG_2.JPG', 'IMG_10.jpeg'],
            $this->galleryOriginalNames($box),
        );
        $this->assertTrue($box->productImages()->orderBy('sort_order')->first()->is_primary);

        $this->assertSame(['loose_a.jpg'], $this->galleryOriginalNames($this->product('علب محارم 1')));
        $this->assertSame(['loose_b.WEBP'], $this->galleryOriginalNames($this->product('علب محارم 2')));

        $mirror = $this->product('مراية صدف 1');
        $this->assertSame('مرايا', $mirror->category->name);
        $this->assertCount(5, $mirror->productImages);

        $this->assertSame(4, Product::query()->count());
        $imageIds = ProductImage::query()->pluck('id')->sort()->values()->all();
        $this->assertCount(10, $imageIds);
        $this->assertSame($imageIds, DB::table('product_image_visual_search_outbox')
            ->where('action', 'upsert')->pluck('product_image_id')->sort()->values()->all());
        foreach (ProductImage::query()->get() as $image) {
            Storage::disk('public')->assertExists($image->image_path);
        }
    }

    public function test_folder_names_are_trimmed_and_unicode_normalized(): void
    {
        // macOS copies can leave a trailing space and decomposed (NFD) Arabic letters in folder names.
        $decomposed = \Normalizer::normalize('شناتي خشب', \Normalizer::FORM_D);
        $this->putPhoto("{$decomposed} /loose.jpg", self::JPEG);
        $this->putPhoto('صناديق صدف /  صندوق 1 /a.png', self::PNG);

        $this->artisan('products:import-owner-photos', ['directory' => $this->root])->assertExitCode(0);

        $bag = $this->product('شناتي خشب 1');
        $this->assertSame('شناتي خشب', $bag->category->name);
        $this->assertSame('صناديق صدف', $this->product('صندوق 1')->category->name);
    }

    public function test_held_out_query_photos_stay_out_of_the_index(): void
    {
        $this->putPhoto('صناديق/صندوق 1/a.png', self::PNG);
        $this->putPhoto('صناديق/صندوق 1/scene-souq-logo.png', self::PNG);
        $this->putPhoto('مرايا/IMG_0327.jpg', self::JPEG);
        $this->putPhoto('مرايا/IMG_0400.jpg', self::JPEG);

        $this->artisan('products:import-owner-photos', [
            'directory' => $this->root,
            '--exclude' => ['scene-souq-logo.png', 'مرايا/IMG_0327.jpg'],
        ])->assertExitCode(0);

        $this->assertSame(['a.png'], $this->galleryOriginalNames($this->product('صندوق 1')));
        // Loose photos are numbered before exclusions, so names do not shift.
        $this->assertSame(['IMG_0400.jpg'], $this->galleryOriginalNames($this->product('مرايا 2')));
        $this->assertSame(2, ProductImage::query()->count());
    }

    public function test_an_exclusion_that_matches_nothing_aborts_before_importing(): void
    {
        $this->putPhoto('صناديق/صندوق 1/a.png', self::PNG);

        $this->artisan('products:import-owner-photos', [
            'directory' => $this->root,
            '--exclude' => ['scene-rooftop-logo.png'],
        ])
            ->expectsOutputToContain('scene-rooftop-logo.png')
            ->assertExitCode(1);

        $this->assertSame(0, Product::query()->count());
    }

    public function test_an_exclusion_naming_photos_in_several_folders_aborts_and_lists_them(): void
    {
        $this->putPhoto('صناديق/صندوق 1/scene-souq-logo.png', self::PNG);
        $this->putPhoto('صناديق/صندوق 2/scene-souq-logo.png', self::PNG);

        $this->artisan('products:import-owner-photos', [
            'directory' => $this->root,
            '--exclude' => ['scene-souq-logo.png'],
        ])
            ->expectsOutputToContain('صناديق/صندوق 1/scene-souq-logo.png')
            ->expectsOutputToContain('صناديق/صندوق 2/scene-souq-logo.png')
            ->assertExitCode(1);
        $this->assertSame(0, Product::query()->count());

        $this->artisan('products:import-owner-photos', [
            'directory' => $this->root,
            '--exclude' => ['صندوق 1/scene-souq-logo.png'],
            '--dry-run' => true,
        ])
            ->expectsOutputToContain('Excluded: صناديق/صندوق 1/scene-souq-logo.png')
            ->assertExitCode(0);
    }

    public function test_a_category_folder_reuses_the_catalog_category_of_that_name(): void
    {
        $existing = Category::query()->create(['name' => 'صناديق', 'name_en' => 'Boxes']);
        $this->putPhoto('صناديق/صندوق 1/a.png', self::PNG);

        $this->artisan('products:import-owner-photos', ['directory' => $this->root])->assertExitCode(0);

        $this->assertSame($existing->id, (int) $this->product('صندوق 1')->category_id);
        $this->assertSame(1, Category::query()->where('name', 'صناديق')->count());
    }

    public function test_a_category_folder_the_category_page_would_refuse_stops_the_import(): void
    {
        $this->putPhoto('غير مصنف/صندوق 1/a.png', self::PNG);

        $this->artisan('products:import-owner-photos', ['directory' => $this->root])
            ->expectsOutputToContain('reserved for products without a category')
            ->assertExitCode(1);

        $this->assertSame(0, Category::query()->count());
        $this->assertSame(0, Product::query()->count());
    }

    public function test_a_dry_run_reports_the_plan_without_creating_anything(): void
    {
        $this->putPhoto('صناديق/صندوق 1/a.png', self::PNG);
        $this->putPhoto('صناديق/b.png', self::PNG);

        $this->artisan('products:import-owner-photos', ['directory' => $this->root, '--dry-run' => true])
            ->expectsOutputToContain('صندوق 1')
            ->expectsOutputToContain('صناديق 1')
            ->assertExitCode(0);

        $this->assertSame(0, Product::query()->count());
        $this->assertSame(0, DB::table('product_image_visual_search_outbox')->count());
    }

    public function test_running_again_skips_products_that_already_exist(): void
    {
        $this->putPhoto('صناديق/صندوق 1/a.png', self::PNG);

        $this->artisan('products:import-owner-photos', ['directory' => $this->root])->assertExitCode(0);
        $this->artisan('products:import-owner-photos', ['directory' => $this->root])
            ->expectsOutputToContain('already exists')
            ->assertExitCode(0);

        $this->assertSame(1, Product::query()->count());
        $this->assertSame(1, ProductImage::query()->count());
    }

    public function test_photos_above_the_gallery_limit_are_shrunk_instead_of_rejected(): void
    {
        $this->putPhoto('صناديق/huge.png', base64_decode(self::PNG).str_repeat("\0", 5 * 1024 * 1024 + 1));
        $shrinker = new class extends ImageMagickPhotoShrinker
        {
            public array $calls = [];

            public function shrink(string $sourcePath, int $maxBytes): string
            {
                $this->calls[] = [basename($sourcePath), $maxBytes];
                $target = tempnam(sys_get_temp_dir(), 'shrunk');
                file_put_contents($target, base64_decode(ImportOwnerPhotosCommandTest::JPEG));

                return $target;
            }
        };
        $this->app->instance(ImageMagickPhotoShrinker::class, $shrinker);

        $this->artisan('products:import-owner-photos', ['directory' => $this->root])->assertExitCode(0);

        $this->assertSame([['huge.png', 5 * 1024 * 1024]], $shrinker->calls);
        $image = $this->product('صناديق 1')->productImages()->firstOrFail();
        $this->assertStringEndsWith('.jpg', $image->image_path);
        $this->assertLessThan(5 * 1024 * 1024, Storage::disk('public')->size($image->image_path));
    }

    public function test_imagemagick_shrinks_and_uprights_a_large_photo(): void
    {
        $magick = (new ImageMagickPhotoShrinker)->binary();
        if ($magick === null) {
            $this->markTestSkipped('ImageMagick is not installed.');
        }

        // A generated 1600x1200 noise photo stored sideways (EXIF orientation 6).
        $source = $this->root.'/sideways.jpg';
        exec(implode(' ', array_map('escapeshellarg', [
            ...$magick, '-size', '1600x1200', 'xc:', '+noise', 'Random', '-quality', '100', $source,
        ])), $output, $status);
        $this->assertSame(0, $status);
        file_put_contents($source, self::withExifOrientation((string) file_get_contents($source), 6));
        $this->assertSame(6, exif_read_data($source)['Orientation'] ?? null);
        $limit = (int) (filesize($source) / 2);

        $shrunk = (new ImageMagickPhotoShrinker)->shrink($source, $limit);

        $this->assertLessThanOrEqual($limit, filesize($shrunk));
        [$width, $height] = getimagesize($shrunk);
        $this->assertGreaterThan($width, $height, 'The EXIF rotation is applied to the pixels.');
        $this->assertSame('image/jpeg', mime_content_type($shrunk));
        @unlink($shrunk);
    }

    /**
     * Writes base64 fixture bytes (or plain text). Trailing bytes after the
     * image data keep every fixture file distinct.
     */
    private function putPhoto(string $relativePath, string $content): void
    {
        $path = $this->root.'/'.$relativePath;
        File::ensureDirectoryExists(dirname($path));
        $bytes = base64_decode($content, true);
        file_put_contents($path, ($bytes === false ? $content : $bytes)."\0".$relativePath);
    }

    /** Inserts a minimal big-endian EXIF APP1 segment holding only an Orientation tag. */
    private static function withExifOrientation(string $jpeg, int $orientation): string
    {
        $tiff = "MM\x00\x2A\x00\x00\x00\x08"
            ."\x00\x01"
            ."\x01\x12\x00\x03\x00\x00\x00\x01".pack('n', $orientation)."\x00\x00"
            ."\x00\x00\x00\x00";
        $payload = "Exif\x00\x00".$tiff;

        return substr($jpeg, 0, 2)."\xFF\xE1".pack('n', strlen($payload) + 2).$payload.substr($jpeg, 2);
    }

    private function product(string $name): Product
    {
        return Product::query()->where('name', $name)->with(['category', 'productImages'])->firstOrFail();
    }

    /** @return list<string> source file names, in gallery order */
    private function galleryOriginalNames(Product $product): array
    {
        $sources = [];
        foreach (File::allFiles($this->root, true) as $file) {
            $sources[md5_file($file->getPathname())] = $file->getFilename();
        }

        return $product->productImages()->orderBy('sort_order')->get()
            ->map(fn (ProductImage $image): string => $sources[md5(Storage::disk('public')->get($image->image_path))] ?? $image->image_path)
            ->all();
    }
}
