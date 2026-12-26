<?php

namespace Tests\Concerns;

use App\Models\User;
use GdImage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/** A signed-in customer with a photo of a box and the damage painted on it. */
trait SendsRestorations
{
    use CreatesPortalFixtures;
    use ReadsSentEmails;

    /** Limits of the tests' own, so that nobody's backend/.env changes what they see. Laravel calls this before the test's setUp(). */
    protected function setUpSendsRestorations(): void
    {
        config([
            'services.mosaic.per_day' => 5,
            'services.mosaic.per_minute' => 100,
            'services.mosaic.give_up_after' => 700,
            'services.mosaic.large_damage_share' => 0.35,
        ]);
    }

    private function signedInCustomer(string $email = 'customer@example.com'): User
    {
        [$user] = $this->createCustomer($email);
        $this->signInPortal($user);

        return $user;
    }

    private function send(?UploadedFile $photo = null, ?UploadedFile $mask = null): TestResponse
    {
        return $this->postRestoration(['photo' => $photo ?? $this->photo(), 'mask' => $mask ?? $this->mask()]);
    }

    /** @param  array<string, UploadedFile>  $files */
    private function postRestoration(array $files): TestResponse
    {
        return $this->post('/api/customers/restorations', $files, ['Accept' => 'application/json']);
    }

    /** Every job of the queue that is due some seconds later. */
    private function step(int $seconds = 10): void
    {
        $this->travel($seconds)->seconds();
        while (DB::table('jobs')->where('available_at', '<=', now()->timestamp)->whereNull('reserved_at')->exists()) {
            $this->runWorker();
        }
    }

    /** @return int a new picture on which the engine works */
    private function sendAndStart(): int
    {
        $id = $this->send()->assertStatus(202)->json('data.restoration.id');
        $this->step(0);
        $this->assertSame('processing', $this->restoration($id)['status']);

        return $id;
    }

    /** A new picture, moved to this state by the test's `$engine` (FakeMosaicEngine). */
    private function inState(string $status): int
    {
        if ($status === 'queued') {
            return $this->send()->json('data.restoration.id');
        }
        $id = $this->sendAndStart();
        $end = ['needs_corners' => 'corners_not_found', 'ready' => 'ready', 'rejected' => 'image_unsuitable', 'failed' => 'error'][$status] ?? null;
        if ($end !== null) {
            $this->engine->finish($end, picture: $status === 'ready' ? $this->restored() : null);
            $this->step();
        }
        $this->assertSame($status, $this->restoration($id)['status']);

        return $id;
    }

    /** The engine's picture: easy to tell from the photo. */
    private function restored(int $width = 400, int $height = 300): string
    {
        $image = imagecreatetruecolor($width, $height);
        imagefill($image, 0, 0, 0xE0E000);

        return $this->encoded($image, 'png');
    }

    /** @return array<string, mixed> the attempt as its owner sees it */
    private function restoration(int $id): array
    {
        return $this->getJson("/api/customers/restorations/{$id}")->assertOk()->json('data.restoration');
    }

    /** Red, green, blue and yellow quarters, from the top left to the bottom right. */
    private function photo(int $width = 400, int $height = 300, string $type = 'jpeg'): UploadedFile
    {
        return $this->file('photo.'.$type, $this->encoded($this->quarters($width, $height), $type));
    }

    /** White on black: a rectangle in the middle that covers this share of the picture. */
    private function mask(int $width = 400, int $height = 300, float $share = 0.1): UploadedFile
    {
        $image = imagecreatetruecolor($width, $height);
        if ($share > 0) {
            $paintedWidth = (int) round($width * sqrt($share));
            $paintedHeight = (int) round($width * $height * $share / $paintedWidth);
            [$left, $top] = [intdiv($width - $paintedWidth, 2), intdiv($height - $paintedHeight, 2)];
            imagefilledrectangle($image, $left, $top, $left + $paintedWidth - 1, $top + $paintedHeight - 1, 0xFFFFFF);
        }

        return $this->file('mask.png', $this->encoded($image, 'png'));
    }

    private function quarters(int $width, int $height): GdImage
    {
        $image = imagecreatetruecolor($width, $height);
        [$x, $y] = [intdiv($width, 2), intdiv($height, 2)];
        imagefilledrectangle($image, 0, 0, $x - 1, $y - 1, 0xE00000);
        imagefilledrectangle($image, $x, 0, $width - 1, $y - 1, 0x00C000);
        imagefilledrectangle($image, 0, $y, $x - 1, $height - 1, 0x0000E0);
        imagefilledrectangle($image, $x, $y, $width - 1, $height - 1, 0xE0E000);

        return $image;
    }

    private function encoded(GdImage $image, string $type): string
    {
        ob_start();
        match ($type) {
            'jpeg' => imagejpeg($image, null, 95),
            'png' => imagepng($image),
            'webp' => imagewebp($image, null, 95),
            'gif' => imagegif($image),
        };

        return ob_get_clean();
    }

    private function file(string $name, string $contents): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, $contents);
    }

    /** What a picture's address answers, decoded. */
    private function picture(string $url): GdImage
    {
        return imagecreatefromstring($this->get($url)->assertOk()->streamedContent());
    }

    /**
     * The colours in the middle of the four quarters: "red green / blue yellow" is the way the photo is upright.
     */
    private function seenIn(GdImage $image): string
    {
        $colour = fn (float $x, float $y): string => $this->colourAt($image, (int) (imagesx($image) * $x), (int) (imagesy($image) * $y));

        return $colour(.25, .25).' '.$colour(.75, .25).' / '.$colour(.25, .75).' '.$colour(.75, .75);
    }

    private function colourAt(GdImage $image, int $x, int $y): string
    {
        $rgb = imagecolorsforindex($image, imagecolorat($image, $x, $y));

        return match (true) {
            $rgb['red'] > 180 && $rgb['green'] > 180 && $rgb['blue'] > 180 => 'white',
            $rgb['red'] > 150 && $rgb['green'] > 150 => 'yellow',
            $rgb['red'] > 150 => 'red',
            $rgb['green'] > 130 => 'green',
            $rgb['blue'] > 150 => 'blue',
            default => 'black',
        };
    }
}
