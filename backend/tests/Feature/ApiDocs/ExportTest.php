<?php

namespace Tests\Feature\ApiDocs;

use App\ApiDocs\ApiReference;
use App\ApiDocs\Schemas;
use Illuminate\Support\Facades\Artisan;

/**
 * The OpenAPI file and the table of route numbers for the report.
 */
class ExportTest extends ApiReferenceTestCase
{
    private string $file;

    protected function setUp(): void
    {
        parent::setUp();
        $this->file = tempnam(sys_get_temp_dir(), 'openapi');
        $this->beforeApplicationDestroyed(fn (): bool => unlink($this->file));
    }

    public function test_one_command_writes_the_document_of_the_page_and_counts_its_routes(): void
    {
        $this->assertSame(0, Artisan::call('api-docs:export', ['file' => $this->file, '--counts' => true]));
        $this->assertEquals($this->reference(), Schemas::decoded(file_get_contents($this->file)));

        preg_match_all('/^\| \**([^|*]+)\** \| \**([^|*]*)\** ?\| \**(\d+)\** \|$/m', Artisan::output(), $rows, PREG_SET_ORDER);
        $counts = collect($rows)->mapWithKeys(fn (array $row): array => [trim("$row[1]: ".trim($row[2])) => (int) $row[3]]);
        foreach (ApiReference::contents() as $role => $topics) {
            foreach ($topics as $topic => $routes) {
                $this->assertSame(count($routes), $counts["$role: $topic"], "$role: $topic");
            }
            $this->assertSame(count(array_merge(...array_values($topics))), $counts["$role: All topics"], $role);
        }
        $this->assertSame(iterator_count($this->operations()), $counts['All roles:']);
    }

    public function test_it_fails_when_it_cannot_write_the_file(): void
    {
        $this->assertSame(1, Artisan::call('api-docs:export', ['file' => $this->file.'/openapi.json']));
    }
}
