<?php

namespace App\Services\shared;

use App\Models\Category;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Translates a category's Arabic name into English through the chatbot service's
 * `POST /translate/category-name`, with the key shared for product names (#327, ADR 0038).
 * Runs on the queue only (TranslateCategoryName): a model call can take longer than the
 * 2 s that #227 allows a request.
 *
 * Every failure keeps no translation, so customers see the Arabic name. An answer that is
 * not a name is recorded against the Arabic name, which is then not sent again until it
 * changes: asking the model again would give the same answer.
 */
class CategoryNameTranslator
{
    /** A category's English name is at most 100 characters, like the staff field. */
    public const MAX_LENGTH = 100;

    /** Seconds the job waits for the service, as for product names (ProductNameTranslator::TIMEOUT). */
    public const TIMEOUT = ProductNameTranslator::TIMEOUT;

    private const UNUSABLE = 'unusable';

    public function translate(int $categoryId): void
    {
        $category = Category::query()->find($categoryId);
        if (! $category || ! $category->needsTranslation()) {
            return;
        }

        $source = (string) $category->name;
        $english = $this->request($categoryId, $source);
        if ($english === null) {
            return;
        }

        // Written only while the Arabic name is still the one translated and staff have
        // not written an English name meanwhile.
        DB::table('categories')
            ->where('id', $categoryId)
            ->where('name', $source)
            ->where(fn ($query) => $query->whereNull('name_en')->orWhere('name_en', ''))
            ->update($english === self::UNUSABLE
                ? ['name_en_auto_failed_source' => $source]
                : ['name_en_auto' => $english, 'name_en_auto_source' => $source, 'name_en_auto_failed_source' => null]);
    }

    /** The English name, self::UNUSABLE for an answer that is not one, or null to try again later. */
    private function request(int $categoryId, string $name): ?string
    {
        $url = rtrim((string) config('services.chatbot.url'), '/');
        $request = Http::baseUrl($url)->acceptJson()->asJson()->connectTimeout(5)->timeout(self::TIMEOUT)
            ->withHeaders(['X-API-Key' => (string) config('services.chatbot.api_key')]);

        try {
            $response = $request->post('/translate/category-name', ['name' => $name]);
        } catch (ConnectionException $exception) {
            Log::warning('CategoryNameTranslator::request could not reach the chatbot service.', [
                'category_id' => $categoryId,
                'exception' => $exception::class,
            ]);

            return null;
        }

        $code = $response->json('detail.code');
        if ($response->failed()) {
            Log::warning('CategoryNameTranslator::request got an error from the chatbot service.', [
                'category_id' => $categoryId,
                'status' => $response->status(),
                'code' => is_string($code) ? $code : null,
            ]);

            return $code === 'translation_unusable' ? self::UNUSABLE : null;
        }

        $english = $response->json('name');
        if (! is_string($english) || ! self::acceptable($english)) {
            Log::warning('CategoryNameTranslator::request got an answer that is not an English category name.', [
                'category_id' => $categoryId,
                'length' => is_string($english) ? mb_strlen($english) : null,
            ]);

            return self::UNUSABLE;
        }

        return trim($english);
    }

    /** Within the length rule, one line of Latin letters, digits 0-9 and name punctuation. */
    private static function acceptable(string $english): bool
    {
        return mb_strlen(trim($english)) <= self::MAX_LENGTH && ProductNameTranslator::latinName($english);
    }
}
