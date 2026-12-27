<?php

namespace Database\Seeders\Demo;

use Random\Engine\Xoshiro256StarStar;
use Random\Randomizer;

/**
 * Chance that falls the same way in every build. Each part of the story throws dice of its own name,
 * so a change in one part leaves the others as they were.
 */
final readonly class Dice
{
    private Randomizer $random;

    public function __construct(string $name)
    {
        $this->random = new Randomizer(new Xoshiro256StarStar(hash('sha256', $name, binary: true)));
    }

    public function between(int $least, int $most): int
    {
        return $this->random->getInt($least, $most);
    }

    /** A share of the day, or of anything else, from 0 to 1. */
    public function share(): float
    {
        return $this->between(0, 10_000) / 10_000;
    }

    public function happens(int $percent): bool
    {
        return $this->between(1, 100) <= $percent;
    }

    /**
     * @template T
     *
     * @param  non-empty-array<T>  $choices
     * @return T
     */
    public function pick(array $choices): mixed
    {
        return array_values($choices)[$this->between(0, count($choices) - 1)];
    }

    /**
     * @param  non-empty-array<array-key, int|float>  $weights
     * @return array-key the key it fell on
     */
    public function weighted(array $weights): int|string
    {
        $point = $this->between(1, max(1, (int) round(array_sum($weights) * 1000)));
        foreach ($weights as $key => $weight) {
            $point -= (int) round($weight * 1000);
            if ($point <= 0) {
                return $key;
            }
        }

        return array_key_last($weights);
    }

    public function text(int $length): string
    {
        return $this->random->getBytesFromString('abcdefghijklmnopqrstuvwxyz0123456789', $length);
    }

    public function uuid(): string
    {
        $hex = bin2hex($this->random->getBytes(16));

        return sprintf('%s-%s-4%s-a%s-%s', substr($hex, 0, 8), substr($hex, 8, 4), substr($hex, 13, 3), substr($hex, 17, 3), substr($hex, 20, 12));
    }
}
