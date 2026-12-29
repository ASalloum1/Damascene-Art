<?php

namespace App\Http\Controllers;

use App\Http\Requests\customers\ListCustomerSceneEditsRequest;
use App\Http\Requests\customers\StoreCustomerSceneEditRequest;
use App\Http\Requests\MarketingSceneDraftRequest;
use App\Http\Resources\Scenes\SceneAllowanceResource;
use App\Models\CustomerSceneEdit;
use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductRequest;
use App\Services\Auth\EnsurePortalGrant;
use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\SceneAllowance;
use App\Services\shared\SceneGenerationService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;

/**
 * Laravel side of the scene editor (frontend/customer-guest/src/room/scenes.ts).
 * Responses use the shapes the frontend reads, not the usual {message, data}
 * envelope: customer-edit returns exactly {id, image_url}, and errors carry
 * {error_code, message}. Model name, token counts and the service URL stay
 * on the server.
 */
class SceneController extends Controller
{
    public const UNAVAILABLE_MESSAGE = SceneGenerationService::UNAVAILABLE_MESSAGE;

    /** Body of the 429 from the scene rate limiters (AppServiceProvider). */
    public const RATE_LIMITED_MESSAGE = 'كثرة المحاولات. حاول مرة أخرى بعد قليل.';

    /** The same person asked for the same scene while it is still being drawn (SceneGenerationService::askOnce). */
    public const IN_PROGRESS_MESSAGE = 'هذا المشهد قيد الرسم الآن. انتظر حتى يكتمل.';

    /** ADR 0011: the approval is saved; only the copy to the public gallery must be retried. */
    public const PUBLICATION_PENDING_MESSAGE = 'اعتُمد المشهد، لكن تعذّر نشره في معرض المنتج الآن. أعد محاولة النشر بعد قليل.';

    public const NOT_FOUND_MESSAGE = 'لم يتم العثور على هذا المشهد.';

    /** How many saved edits «توليداتي السابقة» shows. */
    public const RECENT_CUSTOMER_EDITS = 3;

    public function __construct(
        private readonly SceneGenerationService $sceneService,
    ) {}

    public function themes(): JsonResponse
    {
        $themes = $this->sceneService->themes();

        if ($themes === null) {
            return $this->unavailable();
        }

        return response()->json(['themes' => $themes]);
    }

    /** Said beside the button before anybody pays for a picture; a failed one counts too. */
    public function staffAllowance(Request $request, SceneAllowance $allowance): JsonResponse
    {
        return response()->json(SceneAllowanceResource::make($allowance->of(SceneAllowance::LIMITER, $request))->resolve());
    }

    /**
     * The customer's latest pictures, newest first: of a room («الصور التي صنعتها»), or with `purpose=wish` those of
     * a product as they wished it, so that a page finds the one it waits for. The limit is for display only; older
     * ones stay saved (one may back a custom order). With them comes what is left of the day, so the page says it
     * before the customer looks for a photo.
     */
    public function recentCustomerEdits(ListCustomerSceneEditsRequest $request, SceneAllowance $allowance): JsonResponse
    {
        $product = $request->validated('product');
        $edits = CustomerSceneEdit::query()
            ->where('customer_id', $request->user()->customer->id)
            ->where('purpose', $request->validated('purpose') ?? CustomerSceneEdit::SCENE)
            ->when($product !== null, fn (Builder $query) => $query->where('source_product_id', $product))
            ->select(['id', 'image_path', 'prompt', 'source_product_id'])
            ->lazyByIdDesc(self::RECENT_CUSTOMER_EDITS)
            // A lost image would be a broken thumbnail, so the next older edit takes its place.
            ->filter(fn (CustomerSceneEdit $edit): bool => $this->sceneService->imageExists($edit))
            ->take(self::RECENT_CUSTOMER_EDITS)
            ->map(fn (CustomerSceneEdit $edit): array => [
                'id' => $edit->id,
                'image_url' => $this->sceneService->imageUrl($edit),
                'prompt' => $edit->prompt,
                'product_id' => $edit->source_product_id,
            ])
            ->values()
            ->all();

        return response()->json([
            'edits' => $edits,
            'allowance' => SceneAllowanceResource::make($allowance->of(SceneAllowance::CUSTOMER_LIMITER, $request))->resolve(),
        ]);
    }

    public function storeCustomerEdit(StoreCustomerSceneEditRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $customer = $request->user()->customer;
        $product = $validated['source_type'] === 'catalog' ? (int) $validated['source_product_id'] : null;
        $wish = $validated['prompt'] ?? '';

        try {
            $sceneEdit = match (true) {
                $request->hasFile('place') => $this->sceneService->placeProduct($customer, $product, $request->file('place'), $wish),
                $request->hasFile('image') => $this->sceneService->createCustomerEdit($customer, $request->file('image'), $wish, $validated['source_type'], $product),
                default => $this->sceneService->wishProduct($customer, $product, $wish, $validated['text'] ?? '', $validated['hand'] ?? '', $validated['craft'] ?? ''),
            };
        } catch (ValidationException $refusal) {
            // The same shape as StoreCustomerSceneEditRequest::failedValidation().
            return response()->json(['error_code' => 'validation', 'message' => $refusal->getMessage(), 'errors' => $refusal->errors()], 422);
        }

        if ($sceneEdit === null) {
            return $this->unavailable();
        }

        return response()->json([
            'id' => $sceneEdit->id,
            'image_url' => $this->sceneService->imageUrl($sceneEdit),
        ]);
    }

    /**
     * Admins and online managers draft a scene for a saved card (`product_id`) or, from an add
     * window, without one. Store managers draft only product-less scenes, which reach the gallery
     * through a product request that references them (ADR 0011: the reviewer approves them).
     */
    public function storeMarketingDraft(MarketingSceneDraftRequest $request): JsonResponse
    {
        $data = $request->validated();

        $image = $request->file('image');
        $bytes = file_get_contents($image->getRealPath());
        if (! is_string($bytes)) {
            return $this->unavailable();
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
        $path = $this->sceneService->createMarketingDraftImage($request->user(), $bytes, $mime, $data['theme_id']);

        if ($path === null) {
            return $this->unavailable();
        }

        try {
            $draft = app(EnsurePortalGrant::class)->save($request, fn (): MarketingSceneDraft => MarketingSceneDraft::query()->create([
                'id' => (string) Str::uuid(),
                'user_id' => $request->user()->id,
                'product_id' => $data['product_id'] ?? null,
                'theme_id' => $data['theme_id'],
                'image_path' => $path,
                'status' => 'pending',
            ]));
        } catch (Throwable $exception) {
            $this->sceneService->deleteMarketingDraftImage($path);
            throw $exception;
        }

        return response()->json([
            /** @var string */
            'id' => $draft->id,
            'image_url' => URL::temporarySignedRoute(
                'scene.marketing-draft.preview',
                now()->addMinutes(30),
                ['draft' => $draft->id],
            ),
        ]);
    }

    public function saveMarketingDraft(Request $request, string $draft): JsonResponse
    {
        abort_unless(in_array($request->user()?->type, ['admin', 'online-manager'], true), 403);

        $scene = MarketingSceneDraft::query()->findOrFail($draft);
        abort_unless((int) $scene->user_id === (int) $request->user()->id, 403, 'Only the scene creator can approve this preview.');
        if ($scene->product_id === null) {
            // An add-window draft joins its card through the direct addition that references it.
            throw ValidationException::withMessages(['product_id' => 'Add this scene through the new product gallery.']);
        }

        $scene = DB::transaction(function () use ($draft, $request): MarketingSceneDraft {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $scene = MarketingSceneDraft::query()->whereKey($draft)->lockForUpdate()->firstOrFail();
            if ($scene->status === 'pending') {
                $scene->forceFill([
                    'status' => 'approved',
                    'approved_at' => now(),
                ])->save();
            } elseif ($scene->status !== 'approved') {
                abort(409, 'Only a pending marketing scene can be approved.');
            }

            return $scene->fresh();
        });

        // 16.16: a published scene whose gallery copy was deleted keeps its private original, so
        // saving it again returns it to the gallery. While its gallery copy exists the save is a no-op.
        $inGallery = ProductImage::query()->where('source_marketing_scene_draft_id', $scene->id)->exists();
        if ($scene->published_at !== null && $inGallery) {
            return response()->json(['ok' => true]);
        }
        $firstPublication = $scene->published_at === null;

        $path = $scene->image_path;
        abort_unless(is_string($path), 409, 'The approved marketing scene is awaiting a recoverable private image.');

        try {
            $image = $this->sceneService->publishMarketingDraftImage(
                $path,
                (int) $scene->product_id,
                $request->user(),
                marketingDraftId: $scene->id,
            );
        } catch (ValidationException $exception) {
            // A full gallery is a user decision, not a storage outage: free a slot and retry.
            throw $exception;
        } catch (Throwable $exception) {
            Log::warning('SceneController::saveMarketingDraft could not publish an approved scene.', [
                'marketing_scene_draft_id' => $scene->id,
                'user_id' => $request->user()->id,
                'exception' => $exception::class,
            ]);

            return response()->json([
                'ok' => false,
                'publication_pending' => true,
                'error_code' => 'scene.publication_pending',
                'message' => self::PUBLICATION_PENDING_MESSAGE,
            ], 503);
        }

        // The private original stays (16.16): the scene remains viewable through its preview and can
        // return to the gallery after its gallery copy is deleted.
        MarketingSceneDraft::query()->whereKey($scene->id)->whereNull('published_at')->update(['published_at' => now()]);
        if ($firstPublication && $scene->gallery_index !== null) {
            // A direct addition's retried scene returns to its arranged place (it is never made primary here).
            app(ProductImageGalleryService::class)->moveImage(Product::query()->findOrFail((int) $scene->product_id), (int) $image->id, $scene->gallery_index);
        }

        return response()->json(['ok' => true]);
    }

    public function previewMarketingDraft(string $draft): BinaryFileResponse
    {
        $scene = MarketingSceneDraft::query()->findOrFail($draft);
        if ($scene->status === 'approved') {
            $image = ProductImage::query()->where('source_marketing_scene_draft_id', $scene->id)->first();
            if ($image) {
                return $this->privateImageResponse('public', $image->image_path);
            }
        }

        abort_unless(is_string($scene->image_path), 404);

        return $this->privateImageResponse('local', $scene->image_path);
    }

    public function previewProductRequestScene(int $productRequest): BinaryFileResponse
    {
        $request = ProductRequest::query()->findOrFail($productRequest);
        $path = $request->proposal['marketing_scene']['path'] ?? null;
        abort_unless(is_string($path), 404);

        return $this->privateImageResponse('local', $path);
    }

    public function previewProductRequestImage(int $productRequest, string $imageKey): BinaryFileResponse
    {
        $request = ProductRequest::query()->findOrFail($productRequest);
        $entry = collect($request->proposal['gallery']['entries'] ?? [])->first(
            fn (array $candidate): bool => ($candidate['draft_image_id'] ?? null) === $imageKey,
        );
        $path = $entry['private_path'] ?? null;
        if (! is_string($path) && ($request->proposal['marketing_scene']['draft_image_id'] ?? null) === $imageKey) {
            $path = $request->proposal['marketing_scene']['path'] ?? null;
        }
        abort_unless(is_string($path), 404);

        return $this->privateImageResponse('local', $path);
    }

    /**
     * Idempotent: marking an already-used scene again still answers {ok: true}.
     */
    public function markUsedInOrder(Request $request, int $sceneEdit): JsonResponse
    {
        $scene = CustomerSceneEdit::query()
            ->whereKey($sceneEdit)
            ->where('customer_id', $request->user()->customer->id)
            ->first();

        if ($scene === null) {
            return response()->json([
                'error_code' => 'not_found',
                'message' => self::NOT_FOUND_MESSAGE,
            ], 404);
        }

        if (! $scene->used_in_order) {
            $scene->forceFill([
                'used_in_order' => true,
                'used_in_order_at' => now(),
            ])->save();
        }

        return response()->json(['ok' => true]);
    }

    private function unavailable(): JsonResponse
    {
        return response()->json([
            'error_code' => 'scene.unavailable',
            'message' => self::UNAVAILABLE_MESSAGE,
        ], 503);
    }

    private function privateImageResponse(string $disk, string $path): BinaryFileResponse
    {
        abort_unless(Storage::disk($disk)->exists($path), 404);
        $absolutePath = Storage::disk($disk)->path($path);
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($absolutePath);
        abort_unless(in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true), 404);

        return response()->file($absolutePath, [
            'Content-Type' => $mime,
            'Cache-Control' => 'private, max-age=60',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
