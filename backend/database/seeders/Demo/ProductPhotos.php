<?php

namespace Database\Seeders\Demo;

use App\Services\backoffice\ImageMagickPhotoShrinker;
use Illuminate\Http\UploadedFile;
use Illuminate\Process\Pool;
use Illuminate\Support\Facades\Process;
use RuntimeException;

/**
 * The owner's product photos, made ready for the shop: JPEG at the size the pages use, and a square
 * part of a wide photo when the plan asks for one. The results are kept, so only a new or changed
 * photo is converted by a later build.
 */
class ProductPhotos
{
    private const LONGEST_EDGE = 1600;

    private const QUALITY = 86;

    private const AT_ONCE = 6;

    public function __construct(public readonly string $folder, private readonly string $kept) {}

    public function has(string $file): bool
    {
        return is_file($this->folder.'/'.$file);
    }

    /**
     * @param  list<array{file: string, square?: string}>  $photos
     * @return list<UploadedFile> as if the admin had chosen them in the product form
     */
    public function uploads(array $photos): array
    {
        $this->prepare($photos);

        return array_map(fn (array $photo): UploadedFile => new UploadedFile($this->keptPath($photo), basename($this->keptPath($photo)), 'image/jpeg', test: true), $photos);
    }

    /** @param list<array{file: string, square?: string}> $photos */
    public function prepare(array $photos): void
    {
        if (! is_dir($this->kept)) {
            mkdir($this->kept, 0755, true);
        }
        $new = array_filter($photos, fn (array $photo): bool => ! is_file($this->keptPath($photo)));
        foreach (array_chunk($new, self::AT_ONCE) as $chunk) {
            $this->convert(array_map(fn (array $photo): array => [
                'from' => $this->folder.'/'.$photo['file'],
                'to' => $this->keptPath($photo),
                'square' => $photo['square'] ?? null,
            ], $chunk));
        }
    }

    /** @param list<array{from: string, to: string, square: ?string}> $photos */
    protected function convert(array $photos): void
    {
        $magick = app(ImageMagickPhotoShrinker::class)->binary()
            ?? throw new RuntimeException('ImageMagick (magick or convert) is required to prepare the product photos.');
        $edge = self::LONGEST_EDGE;
        $results = Process::pool(function (Pool $pool) use ($photos, $magick, $edge): void {
            foreach ($photos as $photo) {
                $pool->timeout(60)->command([
                    ...$magick, $photo['from'], '-auto-orient', '-strip',
                    ...$this->squarePart($photo),
                    '-resize', "{$edge}x{$edge}>", '-quality', (string) self::QUALITY,
                    // Written under another name first, so a stopped build leaves no half photo behind.
                    'jpg:'.$photo['to'].'.part',
                ]);
            }
        })->start()->wait();
        foreach ($photos as $index => $photo) {
            $results[$index]->throw();
            rename($photo['to'].'.part', $photo['to']);
        }
    }

    /** @return list<string> */
    private function squarePart(array $photo): array
    {
        if ($photo['square'] === null) {
            return [];
        }
        $edge = min(array_slice(getimagesize($photo['from']), 0, 2));

        return ['-gravity', $photo['square'] === 'left' ? 'West' : 'East', '-crop', "{$edge}x{$edge}+0+0", '+repage'];
    }

    protected function keptPath(array $photo): string
    {
        $source = $this->folder.'/'.$photo['file'];

        return $this->kept.'/'.hash('xxh128', implode('|', [$photo['file'], $photo['square'] ?? '', filemtime($source), filesize($source), self::LONGEST_EDGE, self::QUALITY])).'.jpg';
    }
}
