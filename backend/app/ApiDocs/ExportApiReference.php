<?php

namespace App\ApiDocs;

use Illuminate\Console\Command;

/** Writes the API reference as an OpenAPI file, and the counts of its routes. */
final class ExportApiReference extends Command
{
    protected $signature = 'api-docs:export
        {file=storage/app/openapi.json : Where to write the OpenAPI document}
        {--counts : Print a Markdown table of the number of routes for each role and topic}';

    protected $description = 'Write the API reference as an OpenAPI file';

    public function handle(ApiReference $reference): int
    {
        $path = $this->argument('file');
        // Asked first, because reading the code takes a while.
        if (! is_dir(dirname($path)) || ! is_writable(is_file($path) ? $path : dirname($path)) || file_put_contents($path, $reference->json(JSON_PRETTY_PRINT)."\n") === false) {
            $this->error("Cannot write $path.");

            return self::FAILURE;
        }
        // The counts come from the file that was just written, so both say the same.
        $document = json_decode((string) file_get_contents($path), true);
        if ($this->option('counts')) {
            $this->line(self::countsOf($document));
        } else {
            $this->info(array_sum(array_map(count(...), $document['paths']))." routes written to $path.");
        }

        return self::SUCCESS;
    }

    /** @param  array<string, mixed>  $document */
    public static function countsOf(array $document): string
    {
        $routes = [];
        foreach ($document['paths'] as $methods) {
            foreach ($methods as $operation) {
                $routes[$operation['tags'][0]] = ($routes[$operation['tags'][0]] ?? 0) + 1;
            }
        }
        $topics = array_column($document['tags'], 'x-displayName', 'name');
        $lines = ['| Role | Topic | Routes |', '| --- | --- | ---: |'];
        foreach ($document['x-tagGroups'] as $group) {
            foreach ($group['tags'] as $tag) {
                $lines[] = "| {$group['name']} | {$topics[$tag]} | $routes[$tag] |";
            }
            $lines[] = "| **{$group['name']}** | **All topics** | **".array_sum(array_intersect_key($routes, array_flip($group['tags']))).'** |';
        }

        return implode("\n", [...$lines, '| **All roles** | | **'.array_sum($routes).'** |']);
    }
}
