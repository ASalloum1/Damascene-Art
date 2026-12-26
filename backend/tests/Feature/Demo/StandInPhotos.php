<?php

namespace Tests\Feature\Demo;

use Database\Seeders\Demo\ProductPhotos;

/** The owner's photos are not in the repository, so tests put one small JPEG in place of each. */
final class StandInPhotos extends ProductPhotos
{
    private const JPEG = '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';

    public function has(string $file): bool
    {
        return true;
    }

    protected function keptPath(array $photo): string
    {
        return $this->folder.'/'.hash('xxh128', $photo['file'].($photo['square'] ?? '')).'.jpg';
    }

    protected function convert(array $photos): void
    {
        foreach ($photos as $photo) {
            // The name after the end of the picture keeps the photos apart.
            file_put_contents($photo['to'], base64_decode(self::JPEG).$photo['to']);
        }
    }
}
