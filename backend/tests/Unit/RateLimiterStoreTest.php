<?php

namespace Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** config/cache.php: the counters of the request limits leave the SQLite database, and only that one (ADR 0054). */
class RateLimiterStoreTest extends TestCase
{
    /** @param  array<string, string>  $settings */
    #[DataProvider('environments')]
    public function test_the_counters_stay_out_of_sqlite_only(array $settings, ?string $store): void
    {
        $before = $_SERVER;
        try {
            // Read before the values that phpunit.xml sets.
            $_SERVER = [...$_SERVER, 'CACHE_LIMITER' => '', ...$settings];
            $config = require config_path('cache.php');
        } finally {
            $_SERVER = $before;
        }

        $this->assertSame($store, $config['limiter']);
    }

    /** @return array<string, array{array<string, string>, ?string}> */
    public static function environments(): array
    {
        return [
            '.env.example' => [['CACHE_STORE' => 'database', 'DB_CONNECTION' => 'sqlite'], 'file'],
            'PostgreSQL' => [['CACHE_STORE' => 'database', 'DB_CONNECTION' => 'pgsql'], null],
            'PHPUnit' => [['CACHE_STORE' => 'array', 'DB_CONNECTION' => 'sqlite'], null],
            'an E2E stack' => [['CACHE_STORE' => 'file', 'DB_CONNECTION' => 'sqlite'], null],
            'chosen by hand' => [['CACHE_STORE' => 'database', 'DB_CONNECTION' => 'sqlite', 'CACHE_LIMITER' => 'redis'], 'redis'],
        ];
    }
}
