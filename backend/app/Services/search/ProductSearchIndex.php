<?php

namespace App\Services\search;

use App\Models\Product;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Sleep;
use RuntimeException;

/**
 * The search engine's copy of the products customers may see (Meilisearch, ADR 0062).
 */
class ProductSearchIndex
{
    /** Seconds a customer's search waits for an engine that does not answer: once, then not again for a while. */
    private const CONNECT_SECONDS = 0.2;

    private const SEARCH_SECONDS = 0.5;

    private const LEFT_ALONE_SECONDS = 30;

    /** More than the shop's products: a search has no pages. */
    private const MOST_PRODUCTS = 10000;

    /** Seconds a change of the index may take, in the background. */
    private const CHANGE_SECONDS = 60;

    /**
     * What differs from the engine's own settings. A name counts before a category, though the
     * category has the words closer together («صندوق صدف»). Both languages are named because the engine
     * otherwise guesses one for each short name, and takes some Arabic names for another
     * language («صينية»).
     */
    private const SETTINGS = [
        'searchableAttributes' => ProductSearchDocument::FIELDS,
        'rankingRules' => ['words', 'typo', 'attributeRank', 'proximity', 'wordPosition', 'exactness'],
        'localizedAttributes' => [['attributePatterns' => ['*'], 'locales' => self::LANGUAGES]],
        'pagination' => ['maxTotalHits' => self::MOST_PRODUCTS],
    ];

    private const LANGUAGES = ['ara', 'eng'];

    /** The engine takes part in this app: its URL and its key are both set (fail closed). */
    public static function configured(): bool
    {
        return trim((string) config('product_search.url')) !== ''
            && trim((string) config('product_search.key')) !== '';
    }

    /**
     * Products that have all the words, the closest first. None too when the engine cannot
     * answer, which is logged once and never reaches the customer.
     *
     * @param  list<string>  $words
     * @return list<int>
     */
    public function find(array $words): array
    {
        if (! self::configured() || Cache::store('file')->has(self::leftAloneKey())) {
            return [];
        }

        try {
            $response = $this->engine()->connectTimeout(self::CONNECT_SECONDS)->timeout(self::SEARCH_SECONDS)
                ->post('/indexes/'.self::name().'/search', [
                    'q' => implode(' ', $words),
                    'matchingStrategy' => 'all',
                    'locales' => self::LANGUAGES,
                    'attributesToRetrieve' => ['id'],
                    'limit' => self::MOST_PRODUCTS,
                ]);
        } catch (ConnectionException $exception) {
            return $this->leaveAlone(['exception' => $exception::class]);
        }

        $hits = $response->json('hits');
        if ($response->successful() && is_array($hits)) {
            return array_column($hits, 'id');
        }

        // No index for this database: the engine is well, but nothing has filled it yet.
        return $response->json('code') === 'index_not_found' ? [] : $this->leaveAlone(['status' => $response->status()]);
    }

    /**
     * Compares the index with the shop and sends the difference: safe at any time, and after any
     * outage. One run at a time, so an older run never overwrites a newer one.
     *
     * @return array{products: int, sent: int, removed: int}
     *
     * @throws SearchEngineUnavailable
     */
    public function sync(bool $fromScratch = false): array
    {
        return Cache::store('file')->lock('product-search:sync:'.self::name(), 2 * self::CHANGE_SECONDS)
            ->block(self::CHANGE_SECONDS, fn (): array => $this->compareAndSend($fromScratch));
    }

    /** @return array{products: int, sent: int, removed: int} */
    private function compareAndSend(bool $fromScratch): array
    {
        $index = '/indexes/'.self::name();
        $indexed = $this->ask('GET', $index.'/documents', ['limit' => self::MOST_PRODUCTS])->json('results');
        $changes = [];
        if ($fromScratch && $indexed !== null) {
            $changes[] = $this->ask('DELETE', $index);
            $indexed = null;
        }
        // The settings come first: they also create the index.
        if ($indexed === null || ! $this->hasOurSettings($index)) {
            $changes[] = $this->ask('PATCH', $index.'/settings', self::SETTINGS);
        }

        $indexed = array_column($indexed ?? [], null, 'id');
        $products = Product::query()->customerVisible()->with('category')->orderBy('id')->get()
            ->mapWithKeys(fn (Product $product): array => [$product->id => ProductSearchDocument::of($product)])->all();
        // Loose on purpose: the engine may give the fields back in another order.
        $sent = array_filter($products, fn (array $product): bool => ($indexed[$product['id']] ?? null) != $product);
        $removed = array_keys(array_diff_key($indexed, $products));
        if ($sent !== []) {
            $changes[] = $this->ask('POST', $index.'/documents', array_values($sent));
        }
        if ($removed !== []) {
            $changes[] = $this->ask('POST', $index.'/documents/delete-batch', $removed);
        }

        $this->await(array_map(fn (Response $change): int => (int) $change->json('taskUid'), $changes));
        Cache::store('file')->forget(self::leftAloneKey());

        return ['products' => count($products), 'sent' => count($sent), 'removed' => count($removed)];
    }

    private function hasOurSettings(string $index): bool
    {
        $settings = $this->ask('GET', $index.'/settings')->json();

        return is_array($settings) && array_intersect_key($settings, self::SETTINGS) == self::SETTINGS;
    }

    /**
     * The engine only queues a change; this waits until each one is done.
     *
     * @param  list<int>  $tasks
     */
    private function await(array $tasks): void
    {
        $until = now()->addSeconds(self::CHANGE_SECONDS);
        while ($tasks !== []) {
            $results = $this->ask('GET', '/tasks', ['uids' => implode(',', $tasks), 'limit' => count($tasks)])->json('results');
            foreach ((array) $results as $task) {
                if (in_array($task['status'], ['failed', 'canceled'], true)) {
                    throw new RuntimeException('The search engine refused a change of the index: '.($task['error']['code'] ?? $task['status']).'.');
                }
                if ($task['status'] === 'succeeded') {
                    $tasks = array_values(array_diff($tasks, [$task['uid']]));
                }
            }
            if ($tasks !== []) {
                if (now()->greaterThan($until)) {
                    throw new SearchEngineUnavailable('The search engine did not finish a change of the index.');
                }
                Sleep::for(50)->milliseconds();
            }
        }
    }

    /**
     * An answer from the engine, or its word that there is no index yet.
     *
     * @param  array<int|string, mixed>  $data
     *
     * @throws SearchEngineUnavailable
     */
    private function ask(string $method, string $path, array $data = []): Response
    {
        try {
            $response = $this->engine()->connectTimeout(2)->timeout(20)
                ->send($method, $path, $data === [] ? [] : [$method === 'GET' ? 'query' : 'json' => $data]);
        } catch (ConnectionException $exception) {
            throw new SearchEngineUnavailable('The search engine does not answer.', previous: $exception);
        }

        if ($response->serverError()) {
            throw new SearchEngineUnavailable("The search engine answered {$response->status()}.");
        }
        if ($response->failed() && $response->json('code') !== 'index_not_found') {
            throw new RuntimeException("The search engine refused {$method} {$path}: {$response->status()} {$response->json('code')}.");
        }

        return $response;
    }

    /**
     * One index per database: a test's or a preview's shop never reaches another one's search.
     */
    private static function name(): string
    {
        $database = DB::connection()->getConfig();

        return 'products-'.substr(hash('sha256', json_encode([
            $database['driver'] ?? null, $database['host'] ?? null, $database['port'] ?? null, $database['database'] ?? null,
        ], JSON_THROW_ON_ERROR)), 0, 16);
    }

    private static function leftAloneKey(): string
    {
        return 'product-search:left-alone:'.hash('sha256', (string) config('product_search.url'));
    }

    /**
     * @param  array<string, int|string>  $why
     * @return array{}
     */
    private function leaveAlone(array $why): array
    {
        // In files: the shop's database takes no write from a search.
        Cache::store('file')->put(self::leftAloneKey(), true, self::LEFT_ALONE_SECONDS);
        Log::warning('ProductSearchIndex::find got no answer from the search engine; the database answers.', $why);

        return [];
    }

    private function engine(): PendingRequest
    {
        return Http::baseUrl(rtrim((string) config('product_search.url'), '/'))
            ->withToken((string) config('product_search.key'))
            ->acceptJson()
            ->asJson();
    }
}
