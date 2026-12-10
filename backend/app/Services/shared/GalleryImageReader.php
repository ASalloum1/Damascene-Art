<?php

namespace App\Services\shared;

use App\Exceptions\UnreadableGalleryImageException;
use App\Models\ProductImage;
use App\Support\ProductImagePath;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * Reads a gallery image's bytes the way the visual-search service accepts them:
 * from public storage, or from its external URL.
 */
class GalleryImageReader
{
    public function __construct(private readonly ExternalProductImageFetcher $externalImageFetcher) {}

    /**
     * @return array{bytes: string, mime: string, extension: string}
     *
     * @throws UnreadableGalleryImageException when this image cannot be read
     * @throws RuntimeException when its external URL cannot be fetched
     */
    public function read(ProductImage $image): array
    {
        $path = ProductImagePath::resolveStoragePath($image->image_path);
        $scheme = parse_url($path, PHP_URL_SCHEME);
        if (is_string($scheme) && $scheme !== '') {
            $payload = $this->externalImageFetcher->fetch($path);
            $bytes = $payload['bytes'];
            $mime = $payload['mime'];
        } else {
            if (! Storage::disk('public')->exists($path)) {
                throw new UnreadableGalleryImageException('The gallery image file is missing from public storage.');
            }

            $bytes = Storage::disk('public')->get($path);
            if (! is_string($bytes)) {
                throw new UnreadableGalleryImageException('The gallery image file could not be read from public storage.');
            }
            if (strlen($bytes) > ExternalProductImageFetcher::MAX_BYTES) {
                throw new UnreadableGalleryImageException('The gallery image exceeds the visual-search size limit.');
            }
            $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
            if (! in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
                throw new UnreadableGalleryImageException('The gallery image is not a supported image.');
            }
        }

        $extension = match ($mime) {
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => throw new RuntimeException('The gallery image is not a supported image.'),
        };

        return ['bytes' => $bytes, 'mime' => $mime, 'extension' => $extension];
    }
}
