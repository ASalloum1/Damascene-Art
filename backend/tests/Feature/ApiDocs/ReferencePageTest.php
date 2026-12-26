<?php

namespace Tests\Feature\ApiDocs;

use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\TestCase;

/**
 * What the browser gets in development, where the reference is open.
 */
class ReferencePageTest extends TestCase
{
    use BootsApplicationInEnvironment;

    protected function applicationEnvironment(): string
    {
        return 'local';
    }

    public function test_the_page_and_its_viewer_open_in_development(): void
    {
        $page = $this->get('/docs/api')->assertOk()->assertSee('import { init } from "\/docs\/api\/viewer.js"', false)->assertSee('docs\/api.json', false);
        $viewer = $this->get('/docs/api/viewer.js')->assertOk()->assertHeader('Content-Type', 'text/javascript; charset=utf-8');

        $this->assertSame('text/html; charset=utf-8', strtolower($page->headers->get('Content-Type')));
        $this->assertMatchesRegularExpression('/export\s*\{[^}]*\binit\b/', file_get_contents($viewer->baseResponse->getFile()->getPathname()), 'The page starts the viewer with its export «init».');
    }

    public function test_the_browser_may_ask_no_other_server(): void
    {
        $page = $this->get('/docs/api');

        $this->assertDoesNotMatchRegularExpression('#(https?:)?//[a-z]#i', $page->getContent());
        $this->assertStringContainsString('disableTelemetry: true', $page->getContent());
        $rules = collect(explode('; ', $page->headers->get('Content-Security-Policy')))->mapWithKeys(fn (string $rule): array => [strtok($rule, ' ') => $rule]);
        $this->assertSame("default-src 'none'", $rules['default-src']);
        $this->assertSame("connect-src 'self'", $rules['connect-src']);
        $this->assertDoesNotMatchRegularExpression('#\*|https?:#', $rules->implode(' '));
    }
}
