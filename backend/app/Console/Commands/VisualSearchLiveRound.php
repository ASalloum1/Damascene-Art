<?php

namespace App\Console\Commands;

use App\Models\ProductImage;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Runs the #93 §1 live round: each manifest query goes through the real
 * POST /api/visual-search (so the Laravel bridge is exercised) and the report
 * records the expected product's rank, the top 5, status, and latency. With
 * --raw it also reads unfiltered scores from the service (internal key,
 * min_score=-1) to calibrate VISUAL_SEARCH_MIN_SCORE.
 *
 * Manifest: {"queries": [{"query": "path", "expected": "product name" | "none",
 * "case": "exact" | "other_photo"}]}; query paths are relative to the manifest.
 */
class VisualSearchLiveRound extends Command
{
    private const CASES = ['exact', 'other_photo', 'no_match'];

    protected $signature = 'visual-search:live-round
        {manifest : JSON manifest of query photos and expected products}
        {output : Folder outside the repository for live-round.json and live-round.md}
        {--base-url=http://127.0.0.1:8000 : The running Laravel app}
        {--pause=2.1 : Seconds between queries (the endpoint allows 30 per minute)}
        {--raw : Also read raw scores from the visual-search service for calibration}';

    protected $description = 'Measure visual search on real photos through the Laravel endpoint';

    public function handle(): int
    {
        $manifestPath = (string) $this->argument('manifest');
        $queries = $this->loadManifest($manifestPath);
        if ($queries === null) {
            return self::FAILURE;
        }

        $outputDir = rtrim((string) $this->argument('output'), '/');
        $repository = realpath(base_path('..')) ?: base_path('..');
        $resolvedOutput = $this->absolutePath($outputDir);
        if (str_starts_with($resolvedOutput.'/', rtrim($repository, '/').'/')) {
            $this->error("Write the report outside the repository ({$repository}) so photos and scores never reach git.");

            return self::FAILURE;
        }

        $rows = [];
        foreach ($queries as $index => $query) {
            if ($index > 0 && (float) $this->option('pause') > 0) {
                usleep((int) ((float) $this->option('pause') * 1_000_000));
            }
            $row = $this->searchThroughLaravel($query);
            if ($this->option('raw')) {
                $row['raw'] = $this->rawScores($query);
            }
            $rows[] = $row;
            $this->line(sprintf('%s: HTTP %d, rank %s, %.0f ms', $query['label'], $row['status'], $row['expected_rank'] ?? '-', $row['latency_ms']));
        }

        $report = ['generated_at' => now()->toIso8601String(), 'base_url' => $this->option('base-url'), 'queries' => $rows, 'summary' => $this->summary($rows)];
        if (! is_dir($resolvedOutput)) {
            mkdir($resolvedOutput, 0775, true);
        }
        file_put_contents($resolvedOutput.'/live-round.json', json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION));
        file_put_contents($resolvedOutput.'/live-round.md', $this->markdown($report));
        $this->info("Report written to {$resolvedOutput}/live-round.{json,md}");

        return self::SUCCESS;
    }

    /** @return list<array{label: string, path: string, expected: ?string, case: string}>|null */
    private function loadManifest(string $manifestPath): ?array
    {
        $decoded = is_file($manifestPath) ? json_decode((string) file_get_contents($manifestPath), true) : null;
        $entries = is_array($decoded) ? ($decoded['queries'] ?? $decoded) : null;
        if (! is_array($entries) || $entries === []) {
            $this->error("{$manifestPath} is not a manifest with a non-empty \"queries\" list.");

            return null;
        }

        $baseDir = dirname($this->absolutePath($manifestPath));
        $queries = [];
        $missing = [];
        foreach ($entries as $entry) {
            $label = (string) ($entry['query'] ?? '');
            $path = str_starts_with($label, '/') ? $label : $baseDir.'/'.$label;
            if ($label === '' || ! is_file($path)) {
                $missing[] = $label ?: '(empty query)';

                continue;
            }
            $expected = isset($entry['expected']) ? trim((string) $entry['expected']) : null;
            $expected = in_array(mb_strtolower((string) $expected), ['', 'none'], true) ? null : $expected;
            $case = $expected === null ? 'no_match' : (string) ($entry['case'] ?? 'exact');
            if (! in_array($case, self::CASES, true)) {
                $this->error("Unknown case \"{$case}\" for {$label}; use exact or other_photo.");

                return null;
            }
            $queries[] = ['label' => $label, 'path' => $path, 'expected' => $expected, 'case' => $case];
        }

        if ($missing !== []) {
            $this->error('These query photos do not exist: '.implode(', ', $missing));

            return null;
        }

        return $queries;
    }

    /** @param  array{label: string, path: string, expected: ?string, case: string}  $query @return array<string, mixed> */
    private function searchThroughLaravel(array $query): array
    {
        $started = microtime(true);
        $status = 0;
        $results = [];
        $error = null;
        try {
            $response = Http::accept('application/json')
                ->timeout(60)
                ->attach('file', (string) file_get_contents($query['path']), basename($query['path']))
                ->post(rtrim((string) $this->option('base-url'), '/').'/api/visual-search', ['per_page' => 100]);
            $status = $response->status();
            $results = is_array($response->json('results')) ? $response->json('results') : [];
        } catch (Throwable $exception) {
            $error = $exception::class;
        }
        $latencyMs = round((microtime(true) - $started) * 1000, 1);

        $ranked = array_map(fn (array $result): array => [
            'rank' => (int) ($result['rank'] ?? 0),
            'name' => (string) ($result['product']['name'] ?? ''),
            'score' => (float) ($result['similarity_score'] ?? 0),
        ], array_values(array_filter($results, 'is_array')));
        $expectedRank = null;
        foreach ($ranked as $result) {
            if ($query['expected'] !== null && $result['name'] === $query['expected']) {
                $expectedRank = $result['rank'];

                break;
            }
        }

        $passed = $status === 200 && match ($query['case']) {
            'exact' => $expectedRank === 1,
            'other_photo' => $expectedRank !== null && $expectedRank <= 5,
            'no_match' => $ranked === [],
        };

        return [
            'query' => $query['label'],
            'case' => $query['case'],
            'expected' => $query['expected'],
            'status' => $status,
            'error' => $error,
            'latency_ms' => $latencyMs,
            'result_count' => count($ranked),
            'expected_rank' => $expectedRank,
            'top5' => array_slice($ranked, 0, 5),
            'passed' => $passed,
        ];
    }

    /** @param  array{label: string, path: string, expected: ?string, case: string}  $query @return array<string, mixed> */
    private function rawScores(array $query): array
    {
        try {
            $response = Http::timeout(60)
                ->withHeaders(['X-API-Key' => (string) config('services.visual_search.api_key', '')])
                ->attach('file', (string) file_get_contents($query['path']), basename($query['path']), ['Content-Type' => mime_content_type($query['path']) ?: 'image/jpeg'])
                ->post(rtrim((string) config('services.visual_search.url'), '/').'/api/v1/search', ['all_matches' => 'true', 'views' => 'auto', 'min_score' => '-1']);
        } catch (Throwable $exception) {
            return ['status' => 0, 'error' => $exception::class, 'hits' => []];
        }

        $hits = array_values(array_filter((array) $response->json('results'), 'is_array'));
        $names = ProductImage::query()
            ->whereIn('id', array_map(fn (array $hit): int => (int) ($hit['item_id'] ?? 0), $hits))
            ->with('product:id,name')
            ->get()
            ->mapWithKeys(fn (ProductImage $image): array => [$image->id => $image->product?->name])
            ->all();
        $hits = array_map(fn (array $hit): array => [
            'item_id' => (int) $hit['item_id'],
            'product' => $names[(int) $hit['item_id']] ?? null,
            'score' => (float) $hit['score'],
        ], $hits);
        $expectedScores = array_column(array_filter($hits, fn (array $hit): bool => $query['expected'] !== null && $hit['product'] === $query['expected']), 'score');

        return [
            'status' => $response->status(),
            'top_score' => $hits[0]['score'] ?? null,
            'expected_best_score' => $expectedScores === [] ? null : max($expectedScores),
            'hits' => array_slice($hits, 0, 10),
        ];
    }

    /** @param  list<array<string, mixed>>  $rows @return array<string, mixed> */
    private function summary(array $rows): array
    {
        $passed = [];
        foreach (self::CASES as $case) {
            $caseRows = array_filter($rows, fn (array $row): bool => $row['case'] === $case);
            if ($caseRows !== []) {
                $passed[$case] = count(array_filter($caseRows, fn (array $row): bool => $row['passed'])).'/'.count($caseRows);
            }
        }
        $latencies = array_column($rows, 'latency_ms');
        sort($latencies);

        $summary = [
            'passed' => $passed,
            'latency_ms' => [
                'median' => $latencies[intdiv(count($latencies), 2)] ?? null,
                'max' => $latencies === [] ? null : max($latencies),
                'over_7s' => count(array_filter($latencies, fn (float $latency): bool => $latency > 7000)),
            ],
        ];

        if ($this->option('raw')) {
            $noMatchTops = array_filter(array_map(fn (array $row) => $row['case'] === 'no_match' ? ($row['raw']['top_score'] ?? null) : null, $rows), 'is_float');
            $otherPhotoScores = array_filter(array_map(fn (array $row) => $row['case'] === 'other_photo' ? ($row['raw']['expected_best_score'] ?? null) : null, $rows), 'is_float');
            $summary['calibration'] = [
                'no_match_max_score' => $noMatchTops === [] ? null : max($noMatchTops),
                'other_photo_min_expected_score' => $otherPhotoScores === [] ? null : min($otherPhotoScores),
            ];
        }

        return $summary;
    }

    /** @param  array<string, mixed>  $report */
    private function markdown(array $report): string
    {
        $lines = [
            '# Visual search live round',
            '',
            "Generated {$report['generated_at']} against {$report['base_url']}.",
            '',
            '| Query | Case | Expected | HTTP | Rank | Pass | Latency (ms) | Top 5 |',
            '| --- | --- | --- | --- | --- | --- | --- | --- |',
        ];
        foreach ($report['queries'] as $row) {
            $top = implode('; ', array_map(fn (array $hit): string => sprintf('%s (%.3f)', $hit['name'], $hit['score']), $row['top5']));
            $lines[] = sprintf(
                '| %s | %s | %s | %d | %s | %s | %.0f | %s |',
                $row['query'], $row['case'], $row['expected'] ?? 'none', $row['status'], $row['expected_rank'] ?? '-',
                $row['passed'] ? 'yes' : 'no', $row['latency_ms'], $top ?: '(none)',
            );
        }

        $lines[] = '';
        $lines[] = '## Summary';
        $lines[] = '';
        foreach ($report['summary']['passed'] as $case => $ratio) {
            $lines[] = "- {$case}: {$ratio} passed";
        }
        $latency = $report['summary']['latency_ms'];
        $lines[] = sprintf('- Latency: median %s ms, max %s ms, %d over 7 s', $latency['median'] ?? '-', $latency['max'] ?? '-', $latency['over_7s']);

        if (isset($report['summary']['calibration'])) {
            $calibration = $report['summary']['calibration'];
            $lines[] = '';
            $lines[] = '## Raw scores (min_score = -1)';
            $lines[] = '';
            $lines[] = '| Query | Case | Expected best | Top score | Top 3 raw |';
            $lines[] = '| --- | --- | --- | --- | --- |';
            foreach ($report['queries'] as $row) {
                $top = implode('; ', array_map(fn (array $hit): string => sprintf('%s #%d (%.3f)', $hit['product'] ?? '?', $hit['item_id'], $hit['score']), array_slice($row['raw']['hits'] ?? [], 0, 3)));
                $lines[] = sprintf('| %s | %s | %s | %s | %s |', $row['query'], $row['case'],
                    self::score($row['raw']['expected_best_score'] ?? null), self::score($row['raw']['top_score'] ?? null), $top ?: '(none)');
            }
            $lines[] = '';
            $lines[] = sprintf('- Highest no-match score: %s', self::score($calibration['no_match_max_score']));
            $lines[] = sprintf('- Lowest other-photo score of the expected product: %s', self::score($calibration['other_photo_min_expected_score']));
        }

        return implode("\n", $lines)."\n";
    }

    private static function score(mixed $score): string
    {
        return is_float($score) ? sprintf('%.3f', $score) : '-';
    }

    private function absolutePath(string $path): string
    {
        return str_starts_with($path, '/') ? $path : getcwd().'/'.$path;
    }
}
