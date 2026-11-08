<?php

namespace App\Services\shared;

use App\Models\Customer;
use App\Models\CustomerSceneEdit;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Proxy to the scene-generation service (ai-services/scene-generation).
 *
 * The service URL and its X-API-Key stay on the server. Every failure (not
 * configured, timeout, connection refused, non-2xx, malformed body) returns
 * null so the controller can answer 503 without exposing the URL, the key or
 * the upstream error body. Generated images are stored on the public disk
 * under STORAGE_DIRECTORY; only their URL reaches the browser.
 */
class SceneGenerationService
{
    public const STORAGE_DIRECTORY = 'scenes/customer-edits';

    /** Sniffed MIME type of the returned bytes => file extension. */
    private const IMAGE_EXTENSIONS = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    /**
     * @return array<int, array{id: string, name_en: string, name_ar: string}>|null
     */
    public function themes(): ?array
    {
        $request = $this->request((int) config('services.scene.themes_timeout', 10));

        if ($request === null) {
            return null;
        }

        try {
            $response = $request->get('/themes');
        } catch (ConnectionException $exception) {
            Log::warning('SceneGenerationService::themes could not reach the scene service.', [
                'exception' => $exception::class,
            ]);

            return null;
        }

        $themes = $response->json('themes');

        if ($response->failed() || ! is_array($themes)) {
            Log::error('SceneGenerationService::themes got an error from the scene service.', [
                'status' => $response->status(),
            ]);

            return null;
        }

        $clean = [];

        foreach ($themes as $theme) {
            if (! is_array($theme) || ! is_string($theme['id'] ?? null)) {
                continue;
            }

            $clean[] = [
                'id' => $theme['id'],
                'name_en' => (string) ($theme['name_en'] ?? ''),
                'name_ar' => (string) ($theme['name_ar'] ?? ''),
            ];
        }

        return $clean;
    }

    /**
     * Send the customer's photo and prompt to the service, store the returned
     * image on the public disk and record it.
     */
    public function createCustomerEdit(
        Customer $customer,
        UploadedFile $image,
        string $prompt,
        string $sourceType,
        ?int $sourceProductId,
    ): ?CustomerSceneEdit {
        $request = $this->request((int) config('services.scene.timeout', 120));

        if ($request === null) {
            return null;
        }

        try {
            $response = $request
                ->attach(
                    'image',
                    (string) file_get_contents($image->getRealPath()),
                    'source.'.($image->guessExtension() ?: 'jpg'),
                    ['Content-Type' => (string) $image->getMimeType()],
                )
                ->post('/customer-edit', ['prompt' => $prompt]);
        } catch (ConnectionException $exception) {
            Log::warning('SceneGenerationService::createCustomerEdit could not reach the scene service.', [
                'customer_id' => $customer->id,
                'exception' => $exception::class,
            ]);

            return null;
        }

        if ($response->failed()) {
            // Status only: the upstream body can echo the model's error text.
            Log::error('SceneGenerationService::createCustomerEdit got an error from the scene service.', [
                'customer_id' => $customer->id,
                'status' => $response->status(),
            ]);

            return null;
        }

        $encoded = $response->json('image_base64');
        $bytes = is_string($encoded) ? base64_decode($encoded, true) : false;
        // The service labels every image "image/png", but the model may
        // return JPEG, so trust the bytes, not the label.
        $mime = is_string($bytes) && $bytes !== ''
            ? (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes)
            : false;

        if (! is_string($bytes) || ! isset(self::IMAGE_EXTENSIONS[$mime])) {
            Log::error('SceneGenerationService::createCustomerEdit got a response without a usable image.', [
                'customer_id' => $customer->id,
                'status' => $response->status(),
            ]);

            return null;
        }

        $path = self::STORAGE_DIRECTORY.'/'.Str::uuid().'.'.self::IMAGE_EXTENSIONS[$mime];

        if (! Storage::disk('public')->put($path, $bytes)) {
            Log::error('SceneGenerationService::createCustomerEdit could not store the generated image.', [
                'customer_id' => $customer->id,
            ]);

            return null;
        }

        return CustomerSceneEdit::query()->create([
            'customer_id' => $customer->id,
            'image_path' => $path,
            'prompt' => $prompt,
            'source_type' => $sourceType,
            'source_product_id' => $sourceProductId,
            'model' => is_string($response->json('model')) ? $response->json('model') : null,
            'input_tokens' => (int) $response->json('input_tokens', 0),
            'output_tokens' => (int) $response->json('output_tokens', 0),
        ]);
    }

    public function imageUrl(CustomerSceneEdit $sceneEdit): string
    {
        return Storage::disk('public')->url($sceneEdit->image_path);
    }

    private function request(int $timeout): ?PendingRequest
    {
        $url = rtrim((string) config('services.scene.url'), '/');

        if ($url === '') {
            Log::warning('SceneGenerationService::request has no scene service URL configured (SCENE_SERVICE_URL).');

            return null;
        }

        // The service rejects every call except /health without the key.
        return Http::baseUrl($url)
            ->acceptJson()
            ->withHeaders(['X-API-Key' => (string) config('services.scene.api_key')])
            ->connectTimeout(min(5, $timeout))
            ->timeout($timeout);
    }
}
