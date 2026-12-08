<?php

namespace App\Console\Commands;

use App\Models\Product;
use App\Models\Store;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\ImageMagickPhotoShrinker;
use App\Services\shared\ProductImageGalleryService;
use Illuminate\Console\Command;
use Illuminate\Http\UploadedFile;
use Throwable;

/**
 * Turns the owner's photo folder into catalog products through the real
 * product-creation and gallery path, so every image lands in product_images
 * and the visual-search outbox (#117 owner comment, 2026-12-07):
 *
 *   <dir>/<category>/<product>/<photos>  one product, folder name, first photo primary
 *   <dir>/<category>/<photo>             one-photo product named "<category> N"
 */
class ImportOwnerPhotos extends Command
{
    public const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

    private const SUPPORTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    protected $signature = 'products:import-owner-photos
        {directory : Folder whose subfolders are categories}
        {--exclude=* : Photo to leave out, e.g. a held-out search query: a path relative to the folder, or its end ("صندوق 1/a.png"); a bare name must be unique}
        {--store= : Store ID that owns the categories (default: the central warehouse)}
        {--actor= : Staff email recorded as the uploader (default: the first admin)}
        {--price=100 : Price for every imported product}
        {--quantity=10 : Stock for every imported product (5 or less raises a low-stock alert per product)}
        {--dry-run : Print the plan without creating anything}';

    protected $description = 'Create products and galleries from the owner photo folder (one folder per category)';

    public function __construct(
        private readonly BackofficeService $backofficeService,
        private readonly ImageMagickPhotoShrinker $shrinker,
    ) {
        parent::__construct();
    }

    public function handle(): int
    {
        $root = rtrim((string) $this->argument('directory'), '/');
        if (! is_dir($root)) {
            $this->error("{$root} is not a folder.");

            return self::INVALID;
        }

        $excludes = array_values(array_filter(array_map(
            fn (string $value): string => trim(str_replace('\\', '/', $value), '/'),
            (array) $this->option('exclude'),
        )));
        [$plan, $excludedBy] = $this->plan($root, $excludes);

        $unmatched = array_values(array_filter($excludes, fn (string $exclude): bool => ($excludedBy[$exclude] ?? []) === []));
        if ($unmatched !== []) {
            $this->error('These exclusions match no photo, so nothing was imported: '.implode(', ', $unmatched));

            return self::FAILURE;
        }
        // A bare file name such as IMG_0001.jpg can exist in several product
        // folders; holding out one query photo must not strip the others.
        $ambiguous = array_filter($excludedBy, fn (array $paths): bool => count($paths) > 1);
        if ($ambiguous !== []) {
            foreach ($ambiguous as $exclude => $paths) {
                $this->error("--exclude={$exclude} matches several photos; name the folder too, e.g. --exclude=\"{$paths[0]}\":");
                foreach ($paths as $path) {
                    $this->line("  {$path}");
                }
            }

            return self::FAILURE;
        }

        if ($this->option('dry-run')) {
            foreach ($excludedBy as $paths) {
                $this->line('Excluded: '.$paths[0]);
            }
            foreach ($plan as $product) {
                $this->line(sprintf('%s / %s: %s', $product['category'], $product['name'], implode(', ', array_map('basename', $product['files'])) ?: '(no photos)'));
            }
            $this->info(count($plan).' product(s) planned. Dry run: nothing was created.');

            return self::SUCCESS;
        }

        $store = $this->store();
        $actor = $this->actor();
        if (! $store || ! $actor) {
            $this->error($store ? 'No staff account found for --actor.' : 'No store found for --store.');

            return self::INVALID;
        }

        $created = 0;
        foreach ($plan as $product) {
            if ($product['files'] === []) {
                $this->warn("Skipped «{$product['name']}»: every photo was excluded.");

                continue;
            }
            if ($this->exists($store, $product['category'], $product['name'])) {
                $this->warn("Skipped «{$product['name']}»: it already exists in «{$product['category']}».");

                continue;
            }

            $temporaryFiles = [];
            try {
                $uploads = array_map(function (string $path) use (&$temporaryFiles): UploadedFile {
                    return $this->upload($path, $temporaryFiles);
                }, $product['files']);
                $this->backofficeService->createProduct([
                    'name' => $product['name'],
                    'category_name' => $product['category'],
                    'price' => (float) $this->option('price'),
                    'quantity' => (int) $this->option('quantity'),
                ], $store, $uploads, $actor);
                $created++;
                $this->info(sprintf('Created «%s» in «%s» with %d photo(s).', $product['name'], $product['category'], count($uploads)));
            } catch (Throwable $exception) {
                $this->error("ImportOwnerPhotos could not import «{$product['name']}»: {$exception->getMessage()}");

                return self::FAILURE;
            } finally {
                foreach ($temporaryFiles as $temporaryFile) {
                    @unlink($temporaryFile);
                }
            }
        }

        $this->info("{$created} product(s) created. Index them with: php artisan product-images:sync-visual-search --limit=1000");

        return self::SUCCESS;
    }

    /**
     * @param  list<string>  $excludes
     * @return array{0: list<array{category: string, name: string, files: list<string>}>, 1: array<string, list<string>>}
     */
    private function plan(string $root, array $excludes): array
    {
        $plan = [];
        $excludedBy = array_fill_keys($excludes, []);
        $isExcluded = function (string $relativePath) use ($excludes, &$excludedBy): bool {
            $excluded = false;
            foreach ($excludes as $exclude) {
                if ($relativePath === $exclude || str_ends_with($relativePath, '/'.$exclude)) {
                    $excludedBy[$exclude][] = $relativePath;
                    $excluded = true;
                }
            }

            return $excluded;
        };

        foreach ($this->entries($root) as $categoryEntry) {
            $categoryPath = $root.'/'.$categoryEntry;
            if (! is_dir($categoryPath)) {
                $this->warn("Ignored {$categoryEntry}: photos must sit inside a category folder.");

                continue;
            }

            $category = $this->displayName($categoryEntry);
            $loose = 0;
            foreach ($this->entries($categoryPath) as $entry) {
                $path = $categoryPath.'/'.$entry;
                if (is_dir($path)) {
                    $files = [];
                    foreach ($this->entries($path) as $photo) {
                        $photoPath = $path.'/'.$photo;
                        if (is_dir($photoPath)) {
                            $this->warn("Ignored nested folder {$categoryEntry}/{$entry}/{$photo}.");
                        } elseif ($this->isPhoto($photoPath) && ! $isExcluded("{$categoryEntry}/{$entry}/{$photo}")) {
                            $files[] = $photoPath;
                        }
                    }
                    if (count($files) > ProductImageGalleryService::MAX_IMAGES) {
                        $dropped = array_map('basename', array_slice($files, ProductImageGalleryService::MAX_IMAGES));
                        $this->warn("«{$entry}» keeps its first ".ProductImageGalleryService::MAX_IMAGES.' photos; left out: '.implode(', ', $dropped));
                        $files = array_slice($files, 0, ProductImageGalleryService::MAX_IMAGES);
                    }
                    $plan[] = ['category' => $category, 'name' => $this->displayName($entry), 'files' => $files];

                    continue;
                }

                if (! $this->isPhoto($path)) {
                    continue;
                }
                // Numbered before exclusions, so names stay stable with or without held-out photos.
                $loose++;
                if (! $isExcluded("{$categoryEntry}/{$entry}")) {
                    $plan[] = ['category' => $category, 'name' => "{$category} {$loose}", 'files' => [$path]];
                }
            }
        }

        return [$plan, $excludedBy];
    }

    /** A folder name as a product or category name: NFC, trimmed, single-spaced (macOS copies add NFD and stray spaces). */
    private function displayName(string $folder): string
    {
        $name = class_exists(\Normalizer::class) ? (\Normalizer::normalize($folder, \Normalizer::FORM_C) ?: $folder) : $folder;

        return trim((string) preg_replace('/\s+/u', ' ', $name));
    }

    /** @return list<string> visible entries in natural, case-insensitive order */
    private function entries(string $directory): array
    {
        $entries = array_values(array_filter(
            scandir($directory) ?: [],
            fn (string $entry): bool => ! str_starts_with($entry, '.'),
        ));
        usort($entries, 'strnatcasecmp');

        return $entries;
    }

    private function isPhoto(string $path): bool
    {
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($path);
        if (in_array($mime, self::SUPPORTED_MIME_TYPES, true)) {
            return true;
        }

        $this->warn('Ignored '.basename($path)." ({$mime} is not a JPEG, PNG, or WebP photo).");

        return false;
    }

    /** @param  list<string>  $temporaryFiles */
    private function upload(string $path, array &$temporaryFiles): UploadedFile
    {
        $name = basename($path);
        if (filesize($path) > self::MAX_IMAGE_BYTES) {
            $path = $this->shrinker->shrink($path, self::MAX_IMAGE_BYTES);
            $temporaryFiles[] = $path;
            $name = pathinfo($name, PATHINFO_FILENAME).'.jpg';
            $this->line("Shrank {$name} under 5 MB.");
        }

        return new UploadedFile($path, $name, (new \finfo(FILEINFO_MIME_TYPE))->file($path), null, true);
    }

    private function exists(Store $store, string $category, string $name): bool
    {
        return Product::query()
            ->where('name', $name)
            ->whereHas('category', fn ($query) => $query->where('store_id', $store->id)->where('name', $category))
            ->exists();
    }

    private function store(): ?Store
    {
        $storeId = $this->option('store');

        return $storeId !== null
            ? Store::query()->find((int) $storeId)
            : Store::query()->where('system_key', 'central-warehouse')->first();
    }

    private function actor(): ?User
    {
        $email = $this->option('actor');

        return $email !== null
            ? User::query()->where('email', $email)->whereIn('type', ['admin', 'online-manager', 'store-manager'])->first()
            : User::query()->where('type', 'admin')->orderBy('id')->first();
    }
}
