<?php

namespace Database\Seeders\Concerns;

use App\Models\Customer;
use App\Models\Restoration;
use App\Services\restorations\DamageMask;
use App\Services\restorations\RestorationPictures;
use App\Services\restorations\UprightPhoto;
use App\Support\RestorationStatus;
use GdImage;
use Illuminate\Http\UploadedFile;

/**
 * Restorations (#414) as a customer has them once the engine answered, for the E2E stacks and the owner's
 * previews: no engine runs there. The box is drawn here, so no picture is kept in the repository, and stored
 * through the classes that store a real one.
 */
trait MakesRestorations
{
    /** An attempt with a proposal, or one that ended without. */
    private function makeRestoration(Customer $customer, bool $withProposal, int $width = 1200, int $height = 900): Restoration
    {
        $pictures = app(RestorationPictures::class);
        $photo = UprightPhoto::fromUpload($this->brokenBoxPhoto($width, $height));
        $restoration = Restoration::query()->create([
            'customer_id' => $customer->id,
            'status' => $withProposal ? RestorationStatus::Ready : RestorationStatus::Failed,
            'reason' => $withProposal ? null : 'error',
            'folder' => $pictures->store($photo, DamageMask::fromUpload($this->damageMask($width, $height), $photo)),
            'width' => $photo->width,
            'height' => $photo->height,
            'damage_share' => $withProposal ? 0.12 : null,
            'queued_at' => now(),
            'started_at' => now(),
            'finished_at' => now(),
        ]);
        if ($withProposal) {
            $restoration->update(['proposal' => $pictures->storeProposal($restoration, $this->encoded($this->box($width, $height), 'png'))]);
        }

        return $restoration;
    }

    /** What a customer photographs: the box with a piece of its mosaic missing. */
    private function brokenBoxPhoto(int $width = 1200, int $height = 900): UploadedFile
    {
        $image = $this->box($width, $height);
        imagefilledpolygon($image, $this->damage($width, $height), 0x5B3A22);
        // The grain of the bare wood where the mosaic fell out.
        [$left, $top] = [(int) ($width * .60), (int) ($height * .20)];
        for ($line = 0; $line < 7; $line++) {
            $y = $top + (int) ($height * (.05 + .03 * $line));
            imageline($image, $left + (int) ($width * .04), $y, $left + (int) ($width * .14), $y + 6, 0x452A17);
        }

        return UploadedFile::fake()->createWithContent('box.jpg', $this->encoded($image, 'jpeg'));
    }

    /** What the customer paints over the damage: white on black. */
    private function damageMask(int $width, int $height): UploadedFile
    {
        $image = imagecreatetruecolor($width, $height);
        imagefilledpolygon($image, $this->damage($width, $height), 0xFFFFFF);

        return UploadedFile::fake()->createWithContent('mask.png', $this->encoded($image, 'png'));
    }

    /** @return list<int> the corners of the missing piece */
    private function damage(int $width, int $height): array
    {
        $points = [[.61, .20], [.70, .17], [.79, .23], [.77, .34], [.80, .42], [.70, .46], [.62, .40], [.64, .30]];

        return array_merge(...array_map(fn (array $point): array => [(int) ($point[0] * $width), (int) ($point[1] * $height)], $points));
    }

    /** A walnut lid with a frame of shell and a field of eight-pointed stars. */
    private function box(int $width, int $height): GdImage
    {
        $image = imagecreatetruecolor($width, $height);
        imagefill($image, 0, 0, 0xC9BFAE);
        $rectangle = function (float $inset, int $colour) use ($image, $width, $height): array {
            $margin = (int) (min($width, $height) * $inset);
            imagefilledrectangle($image, $margin, $margin, $width - $margin, $height - $margin, $colour);

            return [$margin, $margin, $width - $margin, $height - $margin];
        };
        $rectangle(.07, 0x4A2C1A);
        $rectangle(.11, 0xEFE6D2);
        $rectangle(.12, 0x2B1A10);
        [$left, $top, $right, $bottom] = $rectangle(.14, 0x7A4A2A);

        $columns = max(1, (int) round(($right - $left) / (min($width, $height) * .12)));
        $rows = max(1, (int) round(($bottom - $top) / (min($width, $height) * .12)));
        for ($row = 0; $row < $rows; $row++) {
            for ($column = 0; $column < $columns; $column++) {
                $x = (int) ($left + ($column + .5) * ($right - $left) / $columns);
                $y = (int) ($top + ($row + .5) * ($bottom - $top) / $rows);
                $size = (int) (min(($right - $left) / $columns, ($bottom - $top) / $rows) / 2);
                $this->star($image, $x, $y, $size, ($row + $column) % 2 === 0 ? 0x9E2B25 : 0x1F6B52);
            }
        }

        return $image;
    }

    private function star(GdImage $image, int $x, int $y, int $size, int $middle): void
    {
        $diamond = fn (int $reach): array => [$x, $y - $reach, $x + $reach, $y, $x, $y + $reach, $x - $reach, $y];
        $side = (int) ($size * .68);
        imagefilledrectangle($image, $x - $side, $y - $side, $x + $side, $y + $side, 0xEFE6D2);
        imagefilledpolygon($image, $diamond((int) ($size * .96)), 0xEFE6D2);
        imagefilledpolygon($image, $diamond((int) ($size * .62)), 0x2B1A10);
        imagefilledpolygon($image, $diamond((int) ($size * .45)), $middle);
    }

    private function encoded(GdImage $image, string $type): string
    {
        ob_start();
        $type === 'png' ? imagepng($image) : imagejpeg($image, null, 92);

        return (string) ob_get_clean();
    }
}
