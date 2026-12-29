<?php

namespace App\Services\shared;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Translates a record's Arabic `name` into English through the chatbot service, which holds
 * the model key (ADR 0038). Product and category names share it; each names its own route,
 * length rule and log wording. Runs on the queue only: a model call can take longer than the
 * 2 s that #227 allows a request.
 *
 * Every failure keeps no translation, so the interface shows the saved name. An answer that
 * is not a name is recorded against the Arabic name, which is then not sent again until it
 * changes. This avoids paying for repeated attempts on the same input.
 */
class ArabicNameTranslator
{
    /**
     * Seconds the job waits for the service: above its provider timeout (LLM_TIMEOUT, 40 s)
     * with its one retry, so an answer the service pays for is not thrown away.
     */
    public const TIMEOUT = 90;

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

    /** Latin letters, digits 0-9 and the punctuation of a name, on one line. */
    public static function latinName(string $english): bool
    {
        return preg_match('/^[\p{Latin}0-9 ,.\'’&()\/+\-]+$/u', trim($english)) === 1;
    }

    /**
     * Asks for the record's current Arabic name and keeps the answer, written only while that
     * name is still the one translated and staff have not written an English name meanwhile.
     *
     * @param  string  $route  the service route, such as /translate/product-name
     * @param  string  $logAs  the caller named in the logs, such as ProductNameTranslator::request
     * @param  string  $noun  what the name names in the logs, such as product
     */
    public function translate(Model $record, string $route, int $maxLength, string $logAs, string $noun): void
    {
        $source = (string) $record->getAttribute('name');
        $answer = $this->request($record, $source, $route, $maxLength, $logAs, $noun);
        if ($answer === null) {
            return;
        }

        // SQLite only: a transaction for one write, so that the worker leaves staff requests alone (PoliteSqliteConnection).
        DB::transaction(fn () => DB::table($record->getTable())
            ->where($record->getKeyName(), $record->getKey())
            ->where('name', $source)
            ->where(fn ($query) => $query->whereNull('name_en')->orWhere('name_en', ''))
            ->update($answer->isUnusable()
                ? ['name_en_auto_failed_source' => $source]
                : ['name_en_auto' => $answer->english, 'name_en_auto_source' => $source, 'name_en_auto_failed_source' => null]));
    }

    /** The service's answer, or null to try again later. */
    private function request(Model $record, string $name, string $route, int $maxLength, string $logAs, string $noun): ?NameTranslation
    {
        $idKey = $noun.'_id';
        $url = rtrim((string) config('services.chatbot.url'), '/');
        $request = Http::baseUrl($url)->acceptJson()->asJson()->connectTimeout(5)->timeout(self::TIMEOUT)
            ->withHeaders(['X-API-Key' => (string) config('services.chatbot.api_key')]);

        try {
            $response = $request->post($route, ['name' => $name]);
        } catch (ConnectionException $exception) {
            Log::warning("{$logAs} could not reach the chatbot service.", [
                $idKey => $record->getKey(),
                'exception' => $exception::class,
            ]);

            return null;
        }

        $code = $response->json('detail.code');
        if ($response->failed()) {
            Log::warning("{$logAs} got an error from the chatbot service.", [
                $idKey => $record->getKey(),
                'status' => $response->status(),
                'code' => is_string($code) ? $code : null,
            ]);

            return $code === 'translation_unusable' ? NameTranslation::unusable() : null;
        }

        $english = $response->json('name');
        if (! is_string($english) || mb_strlen(trim($english)) > $maxLength || ! self::latinName($english)) {
            Log::warning("{$logAs} got an answer that is not an English {$noun} name.", [
                $idKey => $record->getKey(),
                'length' => is_string($english) ? mb_strlen($english) : null,
            ]);

            return NameTranslation::unusable();
        }

        return NameTranslation::name(trim($english));
    }
}
