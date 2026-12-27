<?php

namespace Tests\Feature\admins;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * The database inspector routes are registered only when APP_ENV is local.
 * Everywhere else they must answer like a path that was never defined.
 */
class DatabaseInspectorEnvironmentTest extends TestCase
{
    use BootsApplicationInEnvironment;
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /**
     * @return array<string, array{0: string}>
     */
    public static function nonLocalEnvironments(): array
    {
        return [
            'production' => ['production'],
            'staging' => ['staging'],
            'testing' => ['testing'],
        ];
    }

    protected function applicationEnvironment(): string
    {
        return $this->providedData()[0] ?? 'production';
    }

    /** In production, artisan asks before it makes the tables, and nobody answers when this file runs alone. */
    protected function migrateFreshUsing(): array
    {
        return ['--force' => true];
    }

    #[DataProvider('nonLocalEnvironments')]
    public function test_inspector_routes_do_not_exist_for_an_admin_outside_local(string $environment): void
    {
        $this->assertTrue($this->app->environment($environment));

        $admin = $this->createAdmin();
        $this->signInPortal($admin);

        $this->assertRouteDoesNotExist('GET', 'api/admin/tables');
        $this->assertRouteDoesNotExist('POST', 'api/admin/tables', [
            'table_name' => 'custom_reports',
            'columns' => [
                ['name' => 'title', 'type' => 'string'],
            ],
        ]);
        $this->assertRouteDoesNotExist('POST', 'api/admin/insert', [
            'table_name' => 'categories',
            'data' => ['name' => 'Woodwork'],
        ]);
        // A registered path answers an unsupported verb with 405; a missing one with 404.
        $this->assertRouteDoesNotExist('PUT', 'api/admin/tables');

        $this->assertFalse(Schema::hasTable('custom_reports'));
        $this->assertDatabaseMissing('categories', ['name' => 'Woodwork']);

        // The rest of the admin API is unaffected.
        $this->getJson('/api/admin/dashboard')->assertOk();
    }

    #[DataProvider('nonLocalEnvironments')]
    public function test_inspector_routes_return_404_not_401_for_a_guest_outside_local(string $environment): void
    {
        $this->assertTrue($this->app->environment($environment));

        $this->assertRouteDoesNotExist('GET', 'api/admin/tables');
        $this->assertRouteDoesNotExist('POST', 'api/admin/tables');
        $this->assertRouteDoesNotExist('POST', 'api/admin/insert');

        $this->getJson('/api/admin/dashboard')->assertUnauthorized();
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function assertRouteDoesNotExist(string $method, string $path, array $payload = []): void
    {
        $this->json($method, '/'.$path, $payload)
            ->assertNotFound()
            ->assertJson([
                'message' => "The route {$path} could not be found.",
            ]);
    }
}
