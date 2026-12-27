<?php

namespace Tests\Support;

use Carbon\CarbonImmutable;
use Database\Seeders\Demo\DemoDatabase;
use Database\Seeders\Demo\ProductPhotos;
use GuzzleHttp\Promise\PromiseInterface;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Http;
use Tests\Feature\Demo\StandInPhotos;

/** The demo shop with its whole year (#420), built once for every test that reads it. It is deleted when the tests end. */
final class DemoYear
{
    /** The defense is on this day, a Saturday early in its month. */
    public const AS_OF = '2027-01-09 12:30';

    /** A machine that works for the real shop: each of these reaches a service when it is used. */
    private const REAL_SETTINGS = [
        'mail.default' => 'gmail',
        'queue.default' => 'database',
        'services.typesafe.api_key' => 'a-real-key',
        'services.chatbot.url' => 'http://chatbot.test',
        'services.chatbot.api_key' => 'a-real-key',
        'services.visual_search.url' => 'http://photo-search.test',
        'product_search.key' => 'a-real-key-of-the-search',
    ];

    private static ?string $folder = null;

    /** @var list<string> every service and mailer that the build reached */
    public static array $reached = [];

    /** The folder with `demo.sqlite`. A test that changes the shop works on a copy beside it. */
    public static function folder(): string
    {
        return self::$folder ?? self::build();
    }

    public static function moment(): CarbonImmutable
    {
        return CarbonImmutable::parse(self::AS_OF, 'Asia/Damascus')->utc();
    }

    public static function useStandInPhotos(string $folder): void
    {
        app()->bind(ProductPhotos::class, fn (): StandInPhotos => new StandInPhotos($folder.'/photos', $folder.'/photos'));
    }

    private static function build(): string
    {
        self::$folder = $folder = sys_get_temp_dir().'/damascene-story-'.bin2hex(random_bytes(6));
        mkdir($folder);
        register_shutdown_function(fn () => exec('rm -rf '.escapeshellarg($folder)));
        self::useStandInPhotos($folder);
        $before = config()->all();
        config(self::REAL_SETTINGS);
        Http::fake(function (Request $request): PromiseInterface {
            self::$reached[] = $request->url();

            return Http::response();
        });
        TestCase::assertSame(0, Artisan::call('demo:build', ['--database' => $folder.'/demo.sqlite', '--as-of' => self::AS_OF]), Artisan::output());
        if (config('mail.default') !== 'array') {
            self::$reached[] = 'the mailer '.config('mail.default');
        }
        // Only the build works with these.
        config($before);
        app()->offsetUnset(ProductPhotos::class);

        return $folder;
    }

    public static function open(string $path): void
    {
        (new DemoDatabase($path))->connect();
    }
}
