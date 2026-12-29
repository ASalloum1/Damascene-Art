<?php

namespace App\Services\shared;

use App\Exceptions\UnreadableGalleryImageException;
use App\Http\Controllers\SceneController;
use App\Models\Customer;
use App\Models\CustomerSceneEdit;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use App\Services\Auth\EnsurePortalGrant;
use Closure;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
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
 * The service URL, key and error body stay on the server. Access refusals
 * return scene.down. Other outages return null for the controller's usual
 * 503. Generated images are stored on the public disk under STORAGE_DIRECTORY.
 *
 * A picture takes up to three minutes. Nobody may call this while a transaction
 * is open: SQLite has one writer (ADR 0054).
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

    /** The scene service's details for a photo that nobody can open (its app/main.py), and what the customer reads. */
    private const UNREADABLE = [
        'unreadable place photo' => ['place' => 'تعذّرت قراءة صورة المكان. اختر صورة أخرى.'],
        'unreadable product photo' => ['source_product_id' => self::NO_PRODUCT_PHOTO],
    ];

    private const NO_PRODUCT_PHOTO = 'لا تتوفر صورة لهذا المنتج الآن. اختر منتجاً آخر.';

    /** The scene service's detail when Google drew nothing and bills nothing (its app/main.py). */
    private const NOTHING_BILLED = 'upstream model refused the request';

    public function __construct(
        private readonly ProductImageGalleryService $galleryService,
        private readonly GalleryImageReader $galleryImageReader,
        private readonly SceneAllowance $allowance,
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

    private function customerRequest(): ?PendingRequest
    {
        $timeout = (int) config('services.scene.timeout');

        return $this->request($timeout)?->withHeader('X-Scene-Deadline', (string) (now()->timestamp + $timeout));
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
        $request = $this->customerRequest();

        if ($request === null) {
            return null;
        }
        $photo = $this->attached($request, 'image', 'source', $image);

        return $this->drawCustomerEdit(
            $customer,
            ['customer-edit', 'image', $prompt, $sourceType, $sourceProductId],
            $photo,
            fn (): Response => $request->post('/customer-edit', ['prompt' => $prompt]),
            ['prompt' => $prompt, 'source_type' => $sourceType, 'source_product_id' => $sourceProductId],
        );
    }

    /**
     * Send a product's own photo to the service, which shows the product as if the workshop had already made it as the
     * customer wishes. Every picture starts from that photo with the whole wish, never from the picture before.
     *
     * @param  string  $wish  in the customer's own words; empty when `text` is all they wish
     * @param  string  $text  the words to read on the product, or empty
     * @param  string  $hand  naskh, ruqaa, kufi or empty
     * @param  string  $craft  shell, laser or empty
     *
     * @throws ValidationException when the customer has to choose another product
     */
    public function wishProduct(Customer $customer, int $productId, string $wish, string $text, string $hand, string $craft): ?CustomerSceneEdit
    {
        $request = $this->customerRequest();
        $photo = $request === null ? null : $this->mainPhotoOf(Product::query()->with('productImages')->findOrFail($productId));

        if ($photo === null) {
            return null;
        }
        $request->attach('image', $photo['bytes'], 'product.'.$photo['extension'], ['Content-Type' => $photo['mime']]);
        $fields = ['prompt' => $wish, 'text' => $text, 'hand' => $hand, 'craft' => $craft];

        return $this->drawCustomerEdit(
            $customer,
            ['product-wish', $productId, ...array_values($fields)],
            $photo['bytes'],
            fn (): Response => $request->post('/product-wish', $fields),
            ['purpose' => CustomerSceneEdit::WISH, 'prompt' => $wish, 'source_type' => 'catalog', 'source_product_id' => $productId],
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
        $request = $this->customerRequest();

        if ($request === null) {
            return null;
        }

        $product = Product::query()->with('productImages')->findOrFail($productId);
        $photo = $this->mainPhotoOf($product);

        if ($photo === null) {
            return null;
        }
        $request->attach('image', $photo['bytes'], 'product.'.$photo['extension'], ['Content-Type' => $photo['mime']]);
        $room = $this->attached($request, 'place', 'place', $place);

        return $this->drawCustomerEdit(
            $customer,
            ['customer-edit', 'place', $wish, 'catalog', $productId],
            $room,
            fn (): Response => $request->post('/customer-edit', ['prompt' => $wish, 'product_name' => $product->name]),
            ['prompt' => $wish, 'source_type' => 'catalog', 'source_product_id' => $productId],
        );
    }

    /** Puts a photo that the customer sent on the request. */
    private function attached(PendingRequest $request, string $field, string $name, UploadedFile $photo): string
    {
        $bytes = (string) file_get_contents($photo->getRealPath());
        $request->attach($field, $bytes, $name.'.'.($photo->guessExtension() ?: 'jpg'), ['Content-Type' => (string) $photo->getMimeType()]);

        return $bytes;
    }

    /**
     * @return array{bytes: string, mime: string, extension: string}|null null when it could not be fetched now
     *
     * @throws ValidationException when the product has no usable photo
     */
    private function mainPhotoOf(Product $product): ?array
    {
        // The first of the gallery, as the customer sees it (Product::getImagesAttribute), in the size it was uploaded.
        $main = $product->productImages->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])->first();

        try {
            return $main ? $this->galleryImageReader->read($main) : throw new UnreadableGalleryImageException('The product has no photo.');
        } catch (UnreadableGalleryImageException $exception) {
            Log::warning('SceneGenerationService::mainPhotoOf has no usable photo of the product.', ['product_id' => $product->id, 'reason' => $exception->getMessage()]);

            throw ValidationException::withMessages(['source_product_id' => self::NO_PRODUCT_PHOTO]);
        } catch (RuntimeException $exception) {
            Log::warning('SceneGenerationService::mainPhotoOf could not fetch the photo of the product.', ['product_id' => $product->id, 'reason' => $exception->getMessage()]);

            return null;
        }
    }

    /**
     * Ask the service once, store the picture on the public disk and record it.
     *
     * @param  list<int|string|null>  $wish  what makes this picture another one than the last (askOnce)
     * @param  string  $photo  the bytes of the photo that it starts from
     * @param  Closure(): Response  $ask
     * @param  array<string, int|string|null>  $saved  the rest of the CustomerSceneEdit
     *
     * @throws ValidationException when the service cannot open a photo
     */
    private function drawCustomerEdit(Customer $customer, array $wish, string $photo, Closure $ask, array $saved): ?CustomerSceneEdit
    {
        // A closed tab still gets the result through recentCustomerEdits. Restore the worker's setting afterwards.
        $previous = ignore_user_abort(true);
        try {
            return $this->askOnce(SceneAllowance::CUSTOMER_LIMITER, [$customer->user_id, ...$wish], $photo,
                fn () => $this->allowance->forCustomer(request(), fn () => $this->generateAndSave($customer, $ask, $saved)));
        } finally {
            ignore_user_abort((bool) $previous);
        }
    }

    private function generateAndSave(Customer $customer, Closure $ask, array $saved): ?CustomerSceneEdit
    {
        try {
            $response = $ask();
        } catch (ConnectionException $exception) {
            $unreachable = preg_match('/cURL error (6|7):/', $exception->getMessage());
            Log::warning('SceneGenerationService::generateAndSave lost the scene service.'.($unreachable ? '' : ' Picture possibly billed.'), [
                'customer_id' => $customer->id, 'exception' => $exception::class,
            ]);

            return null;
        }

        $this->checkAvailability($response);
        $detail = $response->json('detail');
        if ($response->status() === 422 && is_string($detail) && isset(self::UNREADABLE[$detail])) {
            throw ValidationException::withMessages(self::UNREADABLE[$detail]);
        }

        if (! $response->successful()) {
            $unbilled = in_array($response->status(), [401, 422], true) || $detail === self::NOTHING_BILLED;
            Log::error('SceneGenerationService::generateAndSave got a service error.'.($unbilled ? '' : ' Picture possibly billed.'), [
                'customer_id' => $customer->id, 'status' => $response->status(),
            ]);

            return null;
        }

        $encoded = $response->json('image_base64');
        $bytes = is_string($encoded) ? base64_decode($encoded, true) : false;
        // Trust the bytes, not the image_mime label (older services labelled JPEG as PNG).
        $mime = is_string($bytes) && $bytes !== ''
            ? (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes)
            : false;

        if (! is_string($bytes) || ! isset(self::IMAGE_EXTENSIONS[$mime]) || strlen($bytes) > self::CUSTOMER_EDIT_MAX_BYTES
            || @getimagesizefromstring($bytes) === false) {
            Log::error('SceneGenerationService::generateAndSave received an unusable picture, possibly billed.', [
                'customer_id' => $customer->id, 'status' => $response->status(),
            ]);

            return null;
        }

        $path = self::STORAGE_DIRECTORY.'/'.Str::uuid().'.'.self::IMAGE_EXTENSIONS[$mime];
        $disk = Storage::disk('public');
        $edit = null;
        try {
            // Retry only local writes, keeping the same picture and path. Never repeat the paid call.
            retry(3, function () use ($disk, $path, $bytes) {
                if (! $disk->put($path, $bytes) || $disk->size($path) !== strlen($bytes)) {
                    throw new RuntimeException('Scene image write failed.');
                }
            }, 50);

            $grant = app(EnsurePortalGrant::class);
            $request = request();
            $edit = retry(3, fn () => $grant->save($request, function () use ($customer, $path, $saved, $response) {
                $picture = CustomerSceneEdit::query()->firstOrCreate([
                    'customer_id' => $customer->id, 'image_path' => $path,
                ], [
                    ...$saved,
                    'model' => is_string($response->json('model')) ? $response->json('model') : null,
                    'input_tokens' => (int) $response->json('input_tokens', 0),
                    'output_tokens' => (int) $response->json('output_tokens', 0),
                ]);
                if (! $picture->exists) {
                    throw new RuntimeException('Scene record was not saved.');
                }

                return $picture;
            }), 50, fn (Throwable $e) => ! ($e instanceof HttpException || $e instanceof HttpResponseException));

            return $edit;
        } catch (Throwable $exception) {
            Log::error('SceneGenerationService::generateAndSave could not save the picture, possibly billed.', [
                'customer_id' => $customer->id, 'exception' => $exception::class,
            ]);
            if ($exception instanceof HttpException || $exception instanceof HttpResponseException) {
                throw $exception;
            }

            return null;
        } finally {
            if ($edit === null) {
                rescue(fn () => $disk->delete($path));
            }
        }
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
            $response = $this->askOnce(SceneAllowance::LIMITER, [$actor->id, 'marketing', $themeId], $bytes, fn (): Response => $request
                ->attach('image', $bytes, 'source.'.self::IMAGE_EXTENSIONS[$sourceMime], ['Content-Type' => $sourceMime])
                ->post('/marketing', ['theme_id' => $themeId]));
        } catch (ConnectionException $exception) {
            Log::warning('SceneGenerationService::createMarketingDraftImage could not reach the scene service.', [
                'user_id' => $actor->id,
                'exception' => $exception::class,
            ]);

            return null;
        }

        $this->checkAvailability($response);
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

    /**
     * The service is paid for each picture. While it draws one, the same wish of the same person (a double press, a
     * second tab, a closed one that is opened again) is refused, and is none of the pictures of the day.
     *
     * @template T
     *
     * @param  string  $limiter  only staff presses are already counted
     * @param  list<int|string|null>  $wish  who asks, and for what
     * @param  Closure(): T  $ask
     * @return T
     */
    private function askOnce(string $limiter, array $wish, string $photo, Closure $ask): mixed
    {
        // Longer than the request waits, so it ends by itself only for a server that was stopped meanwhile.
        $booking = Cache::lock('scene:'.hash('sha256', json_encode([...$wish, hash('sha256', $photo)])), (int) config('services.scene.timeout') + 30);
        if (! $booking->get()) {
            if ($limiter === SceneAllowance::LIMITER) {
                $this->allowance->giveBackStaffDuplicate(request());
            }
            throw new HttpResponseException(response()->json(['error_code' => 'scene.in_progress', 'message' => SceneController::IN_PROGRESS_MESSAGE], 409));
        }
        try {
            return $ask();
        } finally {
            // The picture has come: a busy database must not cost the person the answer.
            rescue(fn () => $booking->release());
        }
    }

    private function checkAvailability(Response $response): void
    {
        if ($response->status() === 502 && $response->json('detail') === 'generation unavailable') {
            throw new HttpResponseException(response()->json([
                'error_code' => 'scene.down',
                'message' => 'الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.',
            ], 503));
        }
    }

    private function request(int $timeout): ?PendingRequest
    {
        $url = rtrim((string) config('services.scene.url'), '/');

        if ($url === '') {
            Log::warning('SceneGenerationService::request has no scene service URL configured (SCENE_SERVICE_URL).');

            return null;
        }

        $key = (string) config('services.scene.api_key');
        if (trim($key) === '') {
            Log::warning('SceneGenerationService::request has no scene service key configured (SCENE_SERVICE_API_KEY).');

            return null;
        }

        return Http::baseUrl($url)
            ->acceptJson()
            ->withHeaders(['X-API-Key' => $key])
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
