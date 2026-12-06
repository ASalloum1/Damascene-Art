<?php

namespace App\Http\Controllers\shared;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Services\shared\ProductImageGalleryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ProductImageGalleryController extends Controller
{
    public function __construct(private readonly ProductImageGalleryService $galleryService) {}

    public function index(int $product): JsonResponse
    {
        return $this->respond(
            function () use ($product): array {
                return DB::transaction(function () use ($product): array {
                    $model = $this->galleryService->lockForGalleryChange(Product::query()->findOrFail($product));
                    $snapshot = $this->galleryService->snapshot($model);

                    return [
                        'images' => $snapshot['images'],
                        'fingerprint' => $snapshot['fingerprint'],
                    ];
                });
            },
            'Product images retrieved successfully.',
            'Unable to retrieve product images right now.',
            'ProductImageGalleryController@index',
        );
    }

    public function store(Request $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $request->validate([
                'images' => ['required', 'array', 'min:1', 'max:5'],
                'images.*' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
            ]);

            return ['images' => $this->galleryService->upload(
                Product::query()->findOrFail($product),
                $data['images'],
                $request->user(),
            )];
        }, 'Product images uploaded successfully.', 'Unable to upload product images right now.', 'ProductImageGalleryController@store', 201);
    }

    public function reorder(Request $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $request->validate([
                'order' => ['required', 'array', 'min:1', 'max:5'],
                'order.*' => ['required', 'integer', 'distinct'],
            ]);

            return ['images' => $this->galleryService->reorder(Product::query()->findOrFail($product), $data['order'])];
        }, 'Product images reordered successfully.', 'Unable to reorder product images right now.', 'ProductImageGalleryController@reorder');
    }

    public function setPrimary(int $product, int $image): JsonResponse
    {
        return $this->respond(
            fn (): array => ['images' => $this->galleryService->setPrimary(Product::query()->findOrFail($product), $image)],
            'Primary product image updated successfully.',
            'Unable to update the primary product image right now.',
            'ProductImageGalleryController@setPrimary',
        );
    }

    public function destroy(Request $request, int $product, int $image): JsonResponse
    {
        return $this->respond(function () use ($request, $product, $image): array {
            $data = $request->validate([
                'replacement_image_id' => ['nullable', 'integer', 'min:1'],
            ]);

            return ['images' => $this->galleryService->delete(
                Product::query()->findOrFail($product),
                $image,
                isset($data['replacement_image_id']) ? (int) $data['replacement_image_id'] : null,
            )];
        }, 'Product image deleted successfully.', 'Unable to delete the product image right now.', 'ProductImageGalleryController@destroy');
    }

    private function respond(
        callable $callback,
        string $message,
        string $errorMessage,
        string $operation,
        int $status = 200,
    ): JsonResponse {
        return $this->handleRequestFailure(function () use ($callback, $message, $status): JsonResponse {
            return response()->json([
                'message' => $message,
                'data' => $callback(),
            ], $status);
        }, $errorMessage, $operation, translateHttpExceptions: true, translateModelNotFound: true);
    }
}
