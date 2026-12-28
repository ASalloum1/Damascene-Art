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
use Illuminate\Support\Facades\Password;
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

    /** What a private names file says: the people who are in the film have other names than database/demo gives them. These are invented too. */
    public const NAMES = [
        'customer1@example.com' => ['زمرّد', 'الكاشف'],
        'customer6@example.com' => ['قتيبة', 'المرعي'],
        'customer7@example.com' => ['شهلاء', 'العظمة'],
        'customer9@example.com' => ['بشر', 'الصواف'],
        'customer11@example.com' => ['وضاح', 'النابلسي'],
        'customer121@example.com' => ['غيداء', 'السمان'],
        'online.manager@example.com' => ['ضرار', 'الأتاسي'],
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
        config([...self::REAL_SETTINGS, 'demo.names_path' => self::writeNames($folder.'/names.json', self::NAMES)]);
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
        // It keeps the connection it was made with, and a second build in the same test would lose a transaction to it.
        app()->forgetInstance('auth.password');
        Password::clearResolvedInstance('auth.password');

        return $folder;
    }

    /**
     * @param  array<string, array{string, string}>  $names  the first and the last name by email
     * @return string the path of the file
     */
    public static function writeNames(string $path, array $names): string
    {
        $people = array_map(fn (string $email, array $name): array => ['email' => $email, 'first_name' => $name[0], 'last_name' => $name[1]], array_keys($names), $names);
        file_put_contents($path, json_encode(['people' => $people], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));

        return $path;
    }

    public static function open(string $path): void
    {
        (new DemoDatabase($path))->connect();
    }
}
