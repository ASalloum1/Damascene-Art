<?php

namespace App\Services\shared;

use App\Exceptions\UnreadableGalleryImageException;
use App\Models\Customer;
use App\Models\CustomerSceneEdit;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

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

    public const MARKETING_DRAFT_DIRECTORY = 'scenes/marketing-drafts';

    public const UNAVAILABLE_MESSAGE = 'خدمة توليد المشاهد غير متاحة حالياً. يرجى المحاولة بعد قليل.';

    /**
     * The output cap for a customer edit (ADR 0026), which becomes the custom-order reference
     * photo. The custom-order form accepts 10 MB since #203; this cap stayed at 2048 KB. The
     * service re-encodes larger edits; anything still larger is refused here.
     */
    public const CUSTOMER_EDIT_MAX_BYTES = 2048 * 1024;

    /** Sniffed MIME type of the returned bytes => file extension. */
    private const IMAGE_EXTENSIONS = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    /** The scene service's detail for a photo of a place that nobody can open (its app/main.py). */
    private const UNREADABLE_PLACE = 'unreadable place photo';

    public function __construct(
        private readonly ProductImageGalleryService $galleryService,
        private readonly GalleryImageReader $galleryImageReader,
    ) {}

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
                /** @var string */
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
        $request = $this->request((int) config('services.scene.timeout'));

        return $request === null ? null : $this->drawCustomerEdit(
            $this->attachUpload($request, 'image', $image, 'source'),
            $customer,
            ['prompt' => $prompt],
            $sourceType,
            $sourceProductId,
        );
    }

    /**
     * Send a product's own photo and the customer's photo of a place to the service, which puts the one into the
     * other. The photo of the place only passes through: it is not stored and stands in no log and no row.
     *
     * @throws ValidationException when the customer has to choose another product or another photo
     */
    public function placeProduct(Customer $customer, int $productId, UploadedFile $place, string $wish): ?CustomerSceneEdit
    {
        $request = $this->request((int) config('services.scene.timeout'));

        if ($request === null) {
            return null;
        }

        $product = Product::query()->with('productImages')->findOrFail($productId);
        // The first of the gallery, as the customer sees it (Product::getImagesAttribute), in the size it was uploaded.
        $main = $product->productImages->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])->first();

        try {
            $photo = $main ? $this->galleryImageReader->read($main) : throw new UnreadableGalleryImageException('The product has no photo.');
        } catch (UnreadableGalleryImageException $exception) {
            Log::warning('SceneGenerationService::placeProduct has no usable photo of the product.', ['product_id' => $productId, 'reason' => $exception->getMessage()]);

            throw ValidationException::withMessages(['source_product_id' => 'لا تتوفر صورة لهذا المنتج الآن. اختر منتجاً آخر.']);
        } catch (RuntimeException $exception) {
            Log::warning('SceneGenerationService::placeProduct could not fetch the photo of the product.', ['product_id' => $productId, 'reason' => $exception->getMessage()]);

            return null;
        }

        return $this->drawCustomerEdit(
            $this->attachUpload($request, 'place', $place, 'place')
                ->attach('image', $photo['bytes'], 'product.'.$photo['extension'], ['Content-Type' => $photo['mime']]),
            $customer,
            ['prompt' => $wish, 'product_name' => $product->name],
            'catalog',
            $productId,
        );
    }

    private function attachUpload(PendingRequest $request, string $field, UploadedFile $photo, string $name): PendingRequest
    {
        return $request->attach(
            $field,
            (string) file_get_contents($photo->getRealPath()),
            $name.'.'.($photo->guessExtension() ?: 'jpg'),
            ['Content-Type' => (string) $photo->getMimeType()],
        );
    }

    /**
     * @param  array<string, string>  $fields
     *
     * @throws ValidationException when the service cannot open the photo of the place
     */
    private function drawCustomerEdit(PendingRequest $request, Customer $customer, array $fields, string $sourceType, ?int $sourceProductId): ?CustomerSceneEdit
    {
        try {
            $response = $request->post('/customer-edit', $fields);
        } catch (ConnectionException $exception) {
            Log::warning('SceneGenerationService::drawCustomerEdit could not reach the scene service.', [
                'customer_id' => $customer->id,
                'exception' => $exception::class,
            ]);

            return null;
        }

        if ($response->status() === 422 && $response->json('detail') === self::UNREADABLE_PLACE) {
            throw ValidationException::withMessages(['place' => 'تعذّرت قراءة صورة المكان. اختر صورة أخرى.']);
        }

        if ($response->failed()) {
            // Status only: the upstream body can echo the model's error text.
            Log::error('SceneGenerationService::drawCustomerEdit got an error from the scene service.', [
                'customer_id' => $customer->id,
                'status' => $response->status(),
            ]);

            return null;
        }

        $encoded = $response->json('image_base64');
        $bytes = is_string($encoded) ? base64_decode($encoded, true) : false;
        // Trust the bytes, not the image_mime label (older services labelled JPEG as PNG).
        $mime = is_string($bytes) && $bytes !== ''
            ? (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes)
            : false;

        if (! is_string($bytes) || ! isset(self::IMAGE_EXTENSIONS[$mime])) {
            Log::error('SceneGenerationService::drawCustomerEdit got a response without a usable image.', [
                'customer_id' => $customer->id,
                'status' => $response->status(),
            ]);

            return null;
        }

        if (strlen($bytes) > self::CUSTOMER_EDIT_MAX_BYTES) {
            Log::error('SceneGenerationService::drawCustomerEdit got an image above the customer-edit output cap.', [
                'customer_id' => $customer->id,
                'bytes' => strlen($bytes),
            ]);

            return null;
        }

        $path = self::STORAGE_DIRECTORY.'/'.Str::uuid().'.'.self::IMAGE_EXTENSIONS[$mime];

        if (! Storage::disk('public')->put($path, $bytes)) {
            Log::error('SceneGenerationService::drawCustomerEdit could not store the generated image.', [
                'customer_id' => $customer->id,
            ]);

            return null;
        }

        return CustomerSceneEdit::query()->create([
            'customer_id' => $customer->id,
            'image_path' => $path,
            'prompt' => $fields['prompt'],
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

    public function imageExists(CustomerSceneEdit $sceneEdit): bool
    {
        return Storage::disk('public')->exists($sceneEdit->image_path);
    }

    public function createMarketingDraftImage(User $actor, string $bytes, string $sourceMime, string $themeId): ?string
    {
        if (! isset(self::IMAGE_EXTENSIONS[$sourceMime]) || $bytes === '') {
            return null;
        }

        $request = $this->request((int) config('services.scene.timeout'));

        if ($request === null) {
            return null;
        }

        try {
            $response = $request
                ->attach('image', $bytes, 'source.'.self::IMAGE_EXTENSIONS[$sourceMime], ['Content-Type' => $sourceMime])
                ->post('/marketing', ['theme_id' => $themeId]);
        } catch (ConnectionException $exception) {
            Log::warning('SceneGenerationService::createMarketingDraftImage could not reach the scene service.', [
                'user_id' => $actor->id,
                'exception' => $exception::class,
            ]);

            return null;
        }

        if ($response->failed()) {
            Log::error('SceneGenerationService::createMarketingDraftImage got an error from the scene service.', [
                'user_id' => $actor->id,
                'status' => $response->status(),
            ]);

            return null;
        }

        $encoded = $response->json('image_base64');
        $generated = is_string($encoded) ? base64_decode($encoded, true) : false;
        $mime = is_string($generated) && $generated !== ''
            ? (new \finfo(FILEINFO_MIME_TYPE))->buffer($generated)
            : false;

        if (! is_string($generated) || ! isset(self::IMAGE_EXTENSIONS[$mime])) {
            Log::error('SceneGenerationService::createMarketingDraftImage got a response without a usable image.', [
                'user_id' => $actor->id,
                'status' => $response->status(),
            ]);

            return null;
        }

        $path = self::MARKETING_DRAFT_DIRECTORY.'/'.Str::uuid().'.'.self::IMAGE_EXTENSIONS[$mime];
        if (! Storage::disk('local')->put($path, $generated)) {
            Log::error('SceneGenerationService::createMarketingDraftImage could not store the generated image.', [
                'user_id' => $actor->id,
            ]);

            return null;
        }

        return $path;
    }

    public function publishMarketingDraftImage(
        string $path,
        int $productId,
        User $actor,
        ?int $productRequestId = null,
        ?string $marketingDraftId = null,
    ): ProductImage {
        abort_if(
            ($productRequestId === null) === ($marketingDraftId === null),
            422,
            'A marketing scene must belong to one product request or draft.',
        );

        $existing = $this->findPublishedMarketingImage($productRequestId, $marketingDraftId);

        if ($existing) {
            return $existing;
        }

        $this->galleryService->validateSceneOwnership($productId, $productRequestId, $marketingDraftId);

        abort_unless(str_starts_with($path, self::MARKETING_DRAFT_DIRECTORY.'/') && Storage::disk('local')->exists($path), 422, 'The marketing scene is no longer available.');

        $bytes = Storage::disk('local')->get($path);
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
        abort_unless(isset(self::IMAGE_EXTENSIONS[$mime]), 422, 'The marketing scene is not a supported image.');

        // The private path includes a random UUID. Reusing it makes a retry
        // after a crash between copying and inserting the gallery row safe.
        $publicPath = 'product-marketing-scenes/'.basename($path);
        if (! Storage::disk('public')->exists($publicPath) && ! Storage::disk('public')->put($publicPath, $bytes)) {
            throw new HttpException(503, 'The marketing scene could not be published.');
        }

        try {
            return $this->galleryService->addMarketingScene(
                $publicPath,
                $productId,
                $actor,
                productRequestId: $productRequestId,
                marketingDraftId: $marketingDraftId,
            );
        } catch (Throwable $exception) {
            $existing = $this->findPublishedMarketingImage($productRequestId, $marketingDraftId);
            if ($existing) {
                return $existing;
            }

            if (! ProductImage::query()->where('image_path', $publicPath)->exists()) {
                Storage::disk('public')->delete($publicPath);
            }

            throw $exception;
        }
    }

    public function deleteMarketingDraftImage(?string $path): void
    {
        if ($path && str_starts_with($path, self::MARKETING_DRAFT_DIRECTORY.'/')) {
            Storage::disk('local')->delete($path);
        }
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

    private function findPublishedMarketingImage(?int $productRequestId, ?string $marketingDraftId): ?ProductImage
    {
        if ($productRequestId === null && $marketingDraftId === null) {
            return null;
        }

        return ProductImage::query()
            ->when($productRequestId !== null, fn ($query) => $query->where('source_product_request_id', $productRequestId))
            ->when($marketingDraftId !== null, fn ($query) => $query->where('source_marketing_scene_draft_id', $marketingDraftId))
            ->first();
    }
}
