<?php

namespace Tests\Feature\reviews;

use App\Models\ProductImage;
use App\Services\shared\ProductImageCleanupService;
use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\SmallProductPhotos;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Mockery;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductImageCleanupCommandTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_failed_private_image_cleanup_remains_queued_and_can_be_retried(): void
    {
        $path = 'product-request-drafts/12/private-image.webp';
        $now = now();
        DB::table('product_image_cleanup_outbox')->insert([
            'disk' => 'local',
            'path' => $path,
            'attempts' => 0,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        $disk = Mockery::mock(FilesystemAdapter::class);
        $disk->shouldReceive('exists')->with($path)->times(3)->andReturn(true, true, true);
        $disk->shouldReceive('delete')->with($path)->twice()->andReturn(false, true);
        Storage::shouldReceive('disk')->with('local')->twice()->andReturn($disk);

        $this->artisan('product-images:cleanup')
            ->assertExitCode(1);
        $this->assertDatabaseHas('product_image_cleanup_outbox', [
            'path' => $path,
            'attempts' => 1,
        ]);

        $this->artisan('product-images:cleanup')
            ->assertExitCode(0);
        $this->assertDatabaseMissing('product_image_cleanup_outbox', ['path' => $path]);
    }

    public function test_missing_private_image_is_acknowledged_as_cleaned(): void
    {
        Storage::fake('local');
        $path = 'scenes/marketing-drafts/missing.webp';
        $now = now();
        DB::table('product_image_cleanup_outbox')->insert([
            'disk' => 'local',
            'path' => $path,
            'attempts' => 0,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $this->artisan('product-images:cleanup')->assertExitCode(0);
        $this->assertDatabaseMissing('product_image_cleanup_outbox', ['path' => $path]);
    }

    public function test_a_failed_thumbnail_deletion_stays_queued_after_the_original_is_gone(): void
    {
        $path = 'product-images/7/retired.webp';
        DB::table('product_image_cleanup_outbox')->insert([
            'disk' => 'public', 'path' => $path, 'attempts' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $disk = Mockery::mock(FilesystemAdapter::class);
        $disk->shouldReceive('url')->with($path)->andReturn('/storage/'.$path);
        $disk->shouldReceive('exists')->with($path)->andReturn(false);
        $disk->shouldReceive('delete')->with(SmallProductPhotos::of($path))->twice()->andReturn(false, true);
        Storage::shouldReceive('disk')->with('public')->andReturn($disk);

        $this->artisan('product-images:cleanup')->assertExitCode(1);
        $this->assertDatabaseHas('product_image_cleanup_outbox', ['path' => $path, 'attempts' => 1]);
        $this->artisan('product-images:cleanup')->assertExitCode(0);
        $this->assertDatabaseMissing('product_image_cleanup_outbox', ['path' => $path]);
    }

    public function test_failed_public_catalog_cleanup_retries_without_changing_the_gallery(): void
    {
        Storage::fake('public');
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Cleanup gallery fixture');
        $galleryService = app(ProductImageGalleryService::class);
        $imagePath = 'product-images/'.$product->id.'/current.webp';
        $retiredPath = 'product-images/'.$product->id.'/retired.webp';
        Storage::disk('public')->put($imagePath, 'current');
        Storage::disk('public')->put($retiredPath, 'retired');
        $image = ProductImage::query()->create([
            'product_id' => $product->id,
            'image_path' => $imagePath,
            'source' => 'uploaded',
            'is_primary' => true,
            'sort_order' => 0,
            'created_by_user_id' => $manager->id,
        ]);
        $product->forceFill(['image' => $imagePath])->save();
        $galleryBefore = collect($galleryService->gallery($product))
            ->map(fn (array $entry): array => [$entry['id'], $entry['image_path'], $entry['sort_order'], $entry['is_primary']])
            ->all();
        $now = now();
        DB::table('product_image_cleanup_outbox')->insert([
            'disk' => 'public',
            'path' => $retiredPath,
            'attempts' => 0,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $storageManager = Storage::getFacadeRoot();
        $failedDisk = Mockery::mock(FilesystemAdapter::class);
        $failedDisk->shouldReceive('url')->with($retiredPath)->andReturn('/storage/'.$retiredPath);
        $failedDisk->shouldReceive('exists')->with($retiredPath)->twice()->andReturn(true, true);
        $failedDisk->shouldReceive('delete')->with($retiredPath)->once()->andReturn(false);
        Storage::shouldReceive('disk')->with('public')->andReturn($failedDisk);

        $this->artisan('product-images:cleanup')->assertExitCode(1);
        $this->assertDatabaseHas('product_image_cleanup_outbox', [
            'disk' => 'public',
            'path' => $retiredPath,
            'attempts' => 1,
        ]);

        Storage::swap($storageManager);
        $this->artisan('product-images:cleanup')->assertExitCode(0);
        $this->assertDatabaseMissing('product_image_cleanup_outbox', ['path' => $retiredPath]);
        $this->assertFalse(Storage::disk('public')->exists($retiredPath));
        $galleryAfter = collect($galleryService->gallery($product->fresh()))
            ->map(fn (array $entry): array => [$entry['id'], $entry['image_path'], $entry['sort_order'], $entry['is_primary']])
            ->all();
        $this->assertSame($galleryBefore, $galleryAfter);
        $this->assertSame((int) $image->id, (int) ProductImage::query()->where('product_id', $product->id)->value('id'));
        $this->assertSame(6, (int) $product->fresh()->amount);
    }

    public function test_public_cleanup_preserves_a_catalog_referenced_file_and_ignores_unmanaged_paths(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Referenced image fixture');
        $path = 'product-marketing-scenes/reused.webp';
        Storage::disk('public')->put($path, 'still used');
        ProductImage::query()->create([
            'product_id' => $product->id,
            'image_path' => $path,
            'source' => 'marketing_scene',
            'is_primary' => true,
            'sort_order' => 0,
        ]);
        $cleanup = app(ProductImageCleanupService::class);
        $cleanup->queuePublicCatalog([$path, 'https://outside.example/file.jpg', '../outside.webp', 'user-uploads/file.webp']);
        $this->assertDatabaseMissing('product_image_cleanup_outbox', ['path' => $path]);
        Storage::disk('public')->assertExists($path);
        $this->assertSame(1, ProductImage::query()->where('product_id', $product->id)->count());
    }

    public function test_rolled_back_gallery_change_does_not_leave_an_actionable_public_cleanup_record(): void
    {
        Storage::fake('public');
        $path = 'product-images/8/rolled-back.webp';
        Storage::disk('public')->put($path, 'still referenced before rollback');
        $cleanup = app(ProductImageCleanupService::class);

        try {
            DB::transaction(function () use ($cleanup, $path): void {
                $cleanup->queuePublicCatalog([$path]);
                throw new \RuntimeException('Simulated gallery transaction rollback.');
            });
        } catch (\RuntimeException $exception) {
            $this->assertSame('Simulated gallery transaction rollback.', $exception->getMessage());
        }

        $this->assertDatabaseMissing('product_image_cleanup_outbox', ['path' => $path]);
        Storage::disk('public')->assertExists($path);
    }
}
