<?php

namespace Tests\Feature\ApiDocs;

use App\ApiDocs\ApiReference;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\TestCase;

/**
 * The API reference as the server gives it, in «local», the only environment where it opens. It needs
 * a migrated database, because the fields of the models are read from their tables. Making it takes
 * seconds, so these tests share one.
 */
abstract class ApiReferenceTestCase extends TestCase
{
    use BootsApplicationInEnvironment;
    use RefreshDatabase;

    private static ?string $openapi = null;

    /** @var array<string, mixed>|null */
    private static ?array $reference = null;

    protected function applicationEnvironment(): string
    {
        return 'local';
    }

    protected function openapi(): string
    {
        return self::$openapi ??= $this->get('/docs/api.json')->assertOk()->getContent();
    }

    /** @return array<string, mixed> */
    protected function reference(): array
    {
        return self::$reference ??= ApiReference::decoded($this->openapi());
    }

    /**
     * One route's part of the document.
     *
     * @return array<string, mixed>
     */
    protected function operation(string $route): array
    {
        [$method, $uri] = explode(' ', $route, 2);

        return $this->reference()['paths'][$uri][strtolower($method)] ?? $this->fail("$route is not in the API reference.");
    }

    /**
     * A schema with its references followed, so a test can look inside.
     *
     * @param  array<string, mixed>  $schema
     * @return array<string, mixed>
     */
    protected function resolved(array $schema): array
    {
        while (isset($schema['$ref'])) {
            $schema = data_get($this->reference(), str_replace('/', '.', substr($schema['$ref'], 2)));
        }

        return $schema;
    }

    /** @return array<string, mixed> the fields a route takes in its body */
    protected function bodyFields(string $route): array
    {
        return $this->resolved(array_values($this->operation($route)['requestBody']['content'])[0]['schema'])['properties'];
    }

    /** @return iterable<string, array<string, mixed>> every route of the document, as «METHOD /uri» */
    protected function operations(): iterable
    {
        foreach ($this->reference()['paths'] as $uri => $methods) {
            foreach ($methods as $method => $operation) {
                yield strtoupper($method).' '.$uri => $operation;
            }
        }
    }
}
