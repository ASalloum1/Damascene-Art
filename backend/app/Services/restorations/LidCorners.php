<?php

namespace App\Services\restorations;

use App\Exceptions\RestorationRefused;

/**
 * The 4 or 8 corners of the box's lid, for an engine that did not find it. The customer's page and the
 * database hold them as shares 0..1 of the photo, the engine takes pixels.
 */
class LidCorners
{
    /**
     * What the engine accepts as a lid (`from_corners` in ai-services/mosaic-restore/engine/lid.py). Asked
     * here first, so that points in a wrong place are put right at once and not after a turn in the line.
     */
    private const SHORTEST_SIDE = 8;

    private const SMALLEST_SHARE = 0.01;

    /**
     * @param  mixed  $corners  what the request says; from any corner, in either direction
     * @return list<array{float, float}>
     */
    public static function fromRequest(mixed $corners, int $width, int $height): array
    {
        if (! is_array($corners) || ! array_is_list($corners) || ! in_array(count($corners), [4, 8], true)) {
            throw self::invalid();
        }
        foreach ($corners as $corner) {
            if (! is_array($corner) || ! array_is_list($corner) || count($corner) !== 2 || ! self::isShare($corner[0]) || ! self::isShare($corner[1])) {
                throw self::invalid();
            }
        }
        if (! self::outlineALid(self::inPixels($corners, $width, $height), $width, $height)) {
            throw self::invalid();
        }

        return $corners;
    }

    /**
     * @param  list<array{float, float}>  $corners
     * @return list<array{float, float}>
     */
    public static function inPixels(array $corners, int $width, int $height): array
    {
        return array_map(fn (array $corner): array => [round($corner[0] * $width, 2), round($corner[1] * $height, 2)], $corners);
    }

    private static function isShare(mixed $value): bool
    {
        return (is_int($value) || is_float($value)) && $value >= 0 && $value <= 1;
    }

    /** @param  list<array{float, float}>  $points */
    private static function outlineALid(array $points, int $width, int $height): bool
    {
        $count = count($points);
        $middleX = array_sum(array_column($points, 0)) / $count;
        $middleY = array_sum(array_column($points, 1)) / $count;
        usort($points, fn (array $a, array $b): int => atan2($a[1] - $middleY, $a[0] - $middleX) <=> atan2($b[1] - $middleY, $b[0] - $middleX));
        $area = 0;
        foreach ($points as $index => [$x, $y]) {
            [$nextX, $nextY] = $points[($index + 1) % $count];
            [$thenX, $thenY] = $points[($index + 2) % $count];
            $turnsInwards = ($nextX - $x) * ($thenY - $nextY) - ($nextY - $y) * ($thenX - $nextX) > 0;
            if (! $turnsInwards || hypot($nextX - $x, $nextY - $y) < self::SHORTEST_SIDE) {
                return false;
            }
            $area += ($x * $nextY - $nextX * $y) / 2;
        }

        return $area >= self::SMALLEST_SHARE * $width * $height;
    }

    private static function invalid(): RestorationRefused
    {
        return new RestorationRefused('corners_invalid', 422);
    }
}
