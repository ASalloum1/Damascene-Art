<?php

namespace App\Services\shared;

use App\Models\Product;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Translates a product's Arabic name into English through the chatbot service, which
 * holds the model key (ADR 0038). Runs on the queue only (TranslateProductName): a model
 * call can take longer than the 2 s that #227 allows a request.
 *
 * Every failure keeps nothing, so the interface shows the saved name.
 */
class ProductNameTranslator
{
    /** The naming rule's length (#264): an English name is at most 70 characters. */
    public const MAX_LENGTH = 70;

    /** Seconds the job waits for the service. */
    private const TIMEOUT = 30;

    public static function enabled(): bool
    {
        return trim((string) config('services.chatbot.url')) !== '';
    }

    /** True when the name has an Arabic letter: the demo catalog's English names need no translation. */
    public static function isArabic(string $name): bool
    {
        return preg_match('/\p{Arabic}/u', $name) === 1;
    }

    public function translate(int $productId): void
    {
        $product = Product::query()->find($productId);
        if (! $product || ! $product->needsTranslation()) {
            return;
        }

        $source = (string) $product->name;
        $english = $this->request($productId, $source);
        if ($english === null) {
            return;
        }

        // Written only while the Arabic name is still the one translated and staff have
        // not written an English name meanwhile.
        DB::table('products')
            ->where('id', $productId)
            ->where('name', $source)
            ->where(fn ($query) => $query->whereNull('name_en')->orWhere('name_en', ''))
            ->update(['name_en_auto' => $english, 'name_en_auto_source' => $source]);
    }

    private function request(int $productId, string $name): ?string
    {
        $url = rtrim((string) config('services.chatbot.url'), '/');
        $request = Http::baseUrl($url)->acceptJson()->asJson()->connectTimeout(5)->timeout(self::TIMEOUT);
        $apiKey = (string) config('services.chatbot.api_key');
        if ($apiKey !== '') {
            $request = $request->withHeaders(['X-API-Key' => $apiKey]);
        }

        try {
            $response = $request->post('/translate/product-name', ['name' => $name]);
        } catch (ConnectionException $exception) {
            Log::warning('ProductNameTranslator::request could not reach the chatbot service.', [
                'product_id' => $productId,
                'exception' => $exception::class,
            ]);

            return null;
        }

        if ($response->failed()) {
            $code = $response->json('detail.code');
            Log::warning('ProductNameTranslator::request got an error from the chatbot service.', [
                'product_id' => $productId,
                'status' => $response->status(),
                'code' => is_string($code) ? $code : null,
            ]);

            return null;
        }

        $english = $response->json('name');
        if (! is_string($english) || ! self::acceptable($english)) {
            Log::warning('ProductNameTranslator::request got an answer that is not an English product name.', [
                'product_id' => $productId,
                'length' => is_string($english) ? mb_strlen($english) : null,
            ]);

            return null;
        }

        return trim($english);
    }

    /** One line, within the length rule, Latin script and digits 0-9 only (ADR 0037). */
    private static function acceptable(string $english): bool
    {
        $english = trim($english);

        return $english !== ''
            && mb_strlen($english) <= self::MAX_LENGTH
            && ! preg_match('/[\r\n]/', $english)
            && ! self::isArabic($english)
            && ! preg_match('/[\x{0660}-\x{0669}\x{06F0}-\x{06F9}]/u', $english);
    }
}
