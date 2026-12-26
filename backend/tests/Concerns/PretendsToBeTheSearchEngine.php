<?php

namespace Tests\Concerns;

use GuzzleHttp\Promise\PromiseInterface;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

/**
 * A stand-in for the part of Meilisearch that keeps an index, for tests without the engine (#418).
 * It holds what it is sent and answers like version 1.60; ProductSearchLiveTest asks the real one.
 */
trait PretendsToBeTheSearchEngine
{
    /** @var array<string, array{settings: array<string, mixed>, documents: array<int, array<string, mixed>>}> */
    protected array $indexes = [];

    /** @var list<string> the changes the engine was asked for, in order */
    protected array $changes = [];

    protected bool $engineRuns = true;

    /** The code of the error every task ends with, or null. */
    protected ?string $taskError = null;

    protected function startStandInEngine(): void
    {
        config(['product_search.url' => 'http://127.0.0.1:9', 'product_search.key' => 'a-key-for-tests-only']);
        Http::fake(['127.0.0.1:9/*' => fn (Request $request) => $this->engineRuns ? $this->answer($request) : Http::failedConnection()]);
    }

    /** @return array<int, array<string, mixed>> the one index's documents, by product id */
    protected function indexed(): array
    {
        $this->assertCount(1, $this->indexes);

        return array_values($this->indexes)[0]['documents'];
    }

    private function answer(Request $request): PromiseInterface
    {
        $path = (string) parse_url($request->url(), PHP_URL_PATH);
        if ($path === '/tasks') {
            parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $query);
            $uids = array_map(intval(...), explode(',', (string) $query['uids']));

            return Http::response(['total' => count($uids), 'results' => array_map(fn (int $uid): array => [
                'uid' => $uid,
                'status' => $this->taskError === null ? 'succeeded' : 'failed',
                'error' => $this->taskError === null ? null : ['code' => $this->taskError],
            ], $uids)]);
        }

        [, , $index] = explode('/', $path);
        $route = $request->method().' '.substr($path, strlen('/indexes/'.$index));
        if (in_array($route, ['GET /documents', 'GET /settings', 'POST /search'], true) && ! isset($this->indexes[$index])) {
            return Http::response(['code' => 'index_not_found'], 404);
        }
        if ($route === 'POST /search') {
            $named = fn (array $document): bool => array_diff(explode(' ', $request['q']), explode(' ', implode(' ', $document))) === [];

            return Http::response(['hits' => array_values(array_filter($this->indexes[$index]['documents'], $named))]);
        }
        if ($route === 'GET /documents') {
            return Http::response(['results' => array_values($this->indexes[$index]['documents'])]);
        }
        if ($route === 'GET /settings') {
            return Http::response($this->indexes[$index]['settings'] + ['displayedAttributes' => ['*']]);
        }

        $this->changes[] = $route;
        if ($route === 'DELETE ') {
            unset($this->indexes[$index]);
        } else {
            $this->indexes[$index] ??= ['settings' => [], 'documents' => []];
            match ($route) {
                'PATCH /settings' => $this->indexes[$index]['settings'] = $request->data(),
                'POST /documents' => $this->indexes[$index]['documents'] = array_replace($this->indexes[$index]['documents'], array_column($request->data(), null, 'id')),
                'POST /documents/delete-batch' => $this->indexes[$index]['documents'] = array_diff_key($this->indexes[$index]['documents'], array_flip($request->data())),
            };
        }

        return Http::response(['taskUid' => count($this->changes), 'status' => 'enqueued'], 202);
    }
}
