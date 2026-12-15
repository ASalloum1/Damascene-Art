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
 * Every failure keeps no translation, so the interface shows the saved name. An answer that
 * is not a name is recorded against the Arabic name, which is then not sent again until it
 * changes: asking the model again would give the same answer.
 */
class ProductNameTranslator
{
    /** The naming rule's length (#264): an English name is at most 70 characters. */
    public const MAX_LENGTH = 70;

    /**
     * Seconds the job waits for the service: above its provider timeout (LLM_TIMEOUT, 40 s)
     * with its one retry, so an answer the service pays for is not thrown away.
     */
    public const TIMEOUT = 90;

    private const UNUSABLE = 'unusable';

    /** The service's URL and the key shared with it are both set (fail closed). */
    public static function enabled(): bool
    {
        return trim((string) config('services.chatbot.url')) !== ''
            && trim((string) config('services.chatbot.api_key')) !== '';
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
            ->update($english === self::UNUSABLE
                ? ['name_en_auto_failed_source' => $source]
                : ['name_en_auto' => $english, 'name_en_auto_source' => $source, 'name_en_auto_failed_source' => null]);
    }

    /**
     * The rules of the staff's English name: optional, within the length rule, in Latin
     * letters with digits 0-9 (ADR 0037).
     *
     * @return array<int, mixed>
     */
    public static function englishNameRules(): array
    {
        return ['nullable', 'string', 'max:'.self::MAX_LENGTH, function (string $attribute, mixed $value, \Closure $fail): void {
            if (is_string($value) && trim($value) !== '' && ! self::latinName($value)) {
                $fail('The English name takes Latin letters, digits 0-9 and simple punctuation only.');
            }
        }];
    }

    /** Latin letters, digits 0-9 and the punctuation of a product name, on one line. */
    public static function latinName(string $english): bool
    {
        return preg_match('/^[\p{Latin}0-9 ,.\'’&()\/+\-]+$/u', trim($english)) === 1;
    }

    /** The English name, self::UNUSABLE for an answer that is not one, or null to try again later. */
    private function request(int $productId, string $name): ?string
    {
        $url = rtrim((string) config('services.chatbot.url'), '/');
        $request = Http::baseUrl($url)->acceptJson()->asJson()->connectTimeout(5)->timeout(self::TIMEOUT)
            ->withHeaders(['X-API-Key' => (string) config('services.chatbot.api_key')]);

        try {
            $response = $request->post('/translate/product-name', ['name' => $name]);
        } catch (ConnectionException $exception) {
            Log::warning('ProductNameTranslator::request could not reach the chatbot service.', [
                'product_id' => $productId,
                'exception' => $exception::class,
            ]);

            return null;
        }

        $code = $response->json('detail.code');
        if ($response->failed()) {
            Log::warning('ProductNameTranslator::request got an error from the chatbot service.', [
                'product_id' => $productId,
                'status' => $response->status(),
                'code' => is_string($code) ? $code : null,
            ]);

            return $code === 'translation_unusable' ? self::UNUSABLE : null;
        }

        $english = $response->json('name');
        if (! is_string($english) || ! self::acceptable($english)) {
            Log::warning('ProductNameTranslator::request got an answer that is not an English product name.', [
                'product_id' => $productId,
                'length' => is_string($english) ? mb_strlen($english) : null,
            ]);

            return self::UNUSABLE;
        }

        return trim($english);
    }

    /** Within the length rule, one line of Latin letters, digits 0-9 and name punctuation. */
    private static function acceptable(string $english): bool
    {
        return mb_strlen(trim($english)) <= self::MAX_LENGTH && self::latinName($english);
    }
}
