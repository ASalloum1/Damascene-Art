<?php

namespace Tests\Unit;

use App\Services\restorations\DamageMask;
use App\Services\restorations\LidCorners;
use App\Services\restorations\UprightPhoto;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Laravel refuses early what the mosaic service (ADR 0059) would refuse later, so it repeats four of its numbers.
 * If one changes there alone, customers get the wrong answer about their own photo.
 */
class MosaicServiceLimitsTest extends TestCase
{
    /** @return array<string, array{int|float, string, string}> our copy, the file with the original, and how it is written there */
    public static function copies(): array
    {
        return [
            'the longest side of a photo' => [UprightPhoto::MAX_SIDE, 'app/config.py', '/MOSAIC_MAX_IMAGE_SIDE: int = Field\((\d+),/'],
            'the painted share of the picture' => [DamageMask::MAX_SHARE_OF_PICTURE, 'app/uploads.py', '/^MAX_DAMAGE_SHARE = ([\d.]+)$/m'],
            'the shortest side of a lid' => [LidCorners::SHORTEST_SIDE, 'engine/lid.py', '/\bsides\.min\(\) >= ([\d.]+)/'],
            'the smallest lid' => [LidCorners::SMALLEST_SHARE, 'engine/lid.py', '/\bcv\.contourArea\(p\) >= ([\d.]+) \* np\.prod\(shape\)/'],
        ];
    }

    #[DataProvider('copies')]
    public function test_a_copied_limit_is_the_services_own(int|float $copy, string $file, string $original): void
    {
        $source = file_get_contents(dirname(__DIR__, 3).'/ai-services/mosaic-restore/'.$file);

        $this->assertSame(1, preg_match_all($original, $source, $found), 'The number is written differently in '.$file.' now.');
        $this->assertSame((float) $found[1][0], (float) $copy);
    }
}
