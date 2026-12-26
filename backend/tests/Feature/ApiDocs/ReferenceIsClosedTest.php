<?php

namespace Tests\Feature\ApiDocs;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\TestCase;

/**
 * Nobody opens the API reference on a server that customers use.
 */
class ReferenceIsClosedTest extends TestCase
{
    use BootsApplicationInEnvironment;

    protected function applicationEnvironment(): string
    {
        return $this->providedData()['environment'] ?? 'production';
    }

    /** @return iterable<string, array{environment: string}> */
    public static function environments(): iterable
    {
        yield 'production' => ['environment' => 'production'];
        yield 'staging' => ['environment' => 'staging'];
        yield 'testing' => ['environment' => 'testing'];
        yield 'empty' => ['environment' => ''];
    }

    #[DataProvider('environments')]
    public function test_the_page_its_file_and_its_viewer_refuse_outside_development(string $environment): void
    {
        $this->assertSame($environment, $this->app->environment());
        foreach (['/docs/api', '/docs/api.json', '/docs/api/viewer.js'] as $address) {
            $this->get($address)->assertNotFound()->assertDontSee('openapi')->assertDontSee('Redoc');
        }
        // The library's own tool, which it always registers.
        $this->get('/_scramble/dev-tools/devtools.js')->assertForbidden();
    }

    public function test_a_server_without_an_environment_counts_as_production(): void
    {
        $kept = [$_ENV['APP_ENV'] ?? null, $_SERVER['APP_ENV'] ?? null, getenv('APP_ENV')];
        unset($_ENV['APP_ENV'], $_SERVER['APP_ENV']);
        putenv('APP_ENV');
        try {
            $this->assertSame('production', (require config_path('app.php'))['env']);
        } finally {
            [$_ENV['APP_ENV'], $_SERVER['APP_ENV']] = $kept;
            putenv("APP_ENV=$kept[2]");
        }
    }
}
