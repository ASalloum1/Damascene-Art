<?php

namespace App\Services\shared;

use App\Models\Store;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class BranchTextTranslator
{
    public function translate(int $storeId, string $field): void
    {
        $store = Store::find($storeId);
        if (! $store || ! $store->needsTranslation($field)) {
            return;
        }

        $source = $store->getAttribute($field);
        try {
            $response = Http::baseUrl(config('services.chatbot.url'))->acceptJson()
                ->connectTimeout(5)->timeout(ArabicNameTranslator::TIMEOUT)
                ->withHeaders(['X-API-Key' => config('services.chatbot.api_key')])
                ->post('/translate/branch-text', ['field' => $field, 'text' => $source]);
        } catch (ConnectionException $exception) {
            Log::warning('BranchTextTranslator::translate could not reach the chatbot.', [
                'store_id' => $storeId, 'field' => $field, 'exception' => $exception::class,
            ]);

            return;
        }

        $english = $response->json('text');
        $refused = $response->json('detail.code') === 'translation_unusable';
        if ($response->successful() && ! (is_string($english) && $this->usable($field, $source, trim($english)))) {
            $refused = true;
        }
        if ($refused || ! $response->successful()) {
            Log::warning('BranchTextTranslator::translate failed.', [
                'store_id' => $storeId, 'field' => $field, 'status' => $response->status(), 'unusable' => $refused,
            ]);
            // An unusable answer is kept against its Arabic text; a service failure is asked again later.
            if ($refused) {
                $this->write($storeId, $field, $source, [$field.'_en_auto_failed_source' => $source]);
            }

            return;
        }

        $this->write($storeId, $field, $source, [
            $field.'_en_auto' => trim($english),
            $field.'_en_auto_source' => $source,
            $field.'_en_auto_failed_source' => null,
        ]);
    }

    /** Writes only while the Arabic text is the one translated and no English was written meanwhile. */
    private function write(int $storeId, string $field, string $source, array $values): void
    {
        // SQLite only: a transaction for one write, so that the worker leaves staff requests alone (PoliteSqliteConnection).
        DB::transaction(fn () => DB::table('stores')->where('id', $storeId)->where('kind', 'physical')
            ->where($field, $source)
            ->where(fn ($query) => $query->whereNull($field.'_en')->orWhere($field.'_en', ''))
            ->update($values));
    }

    private function usable(string $field, string $source, string $english): bool
    {
        if (! preg_match('/\p{Latin}/u', $english) || preg_match('/(?!\p{Latin}|[0-9])[\p{L}\p{Nd}]/u', $english)) {
            return false;
        }

        return match ($field) {
            'name' => mb_strlen($english) <= 70 && ! preg_match('/\R/u', $english),
            'address' => ! preg_match('/\R/u', $english),
            'description' => mb_strlen($english) <= 3 * mb_strlen($source),
        };
    }
}
