<?php

namespace App\Http\Controllers\shared;

use App\Http\Controllers\Controller;
use App\Http\Requests\ProductImages\DeleteImageRequest;
use App\Http\Requests\ProductImages\ReorderImagesRequest;
use App\Http\Requests\ProductImages\UploadImagesRequest;
use App\Models\Product;
use App\Services\shared\ProductImageGalleryService;
use Illuminate\Http\JsonResponse;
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

    public function store(UploadImagesRequest $request, int $product): JsonResponse
    {
        return $this->respond(fn (): array => ['images' => $this->galleryService->upload(
            Product::query()->findOrFail($product),
            $request->validated('images'),
            $request->user(),
        )], 'Product images uploaded successfully.', 'Unable to upload product images right now.', 'ProductImageGalleryController@store', 201);
    }

    public function reorder(ReorderImagesRequest $request, int $product): JsonResponse
    {
        return $this->respond(fn (): array => [
            'images' => $this->galleryService->reorder(Product::query()->findOrFail($product), $request->validated('order')),
        ], 'Product images reordered successfully.', 'Unable to reorder product images right now.', 'ProductImageGalleryController@reorder');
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

    public function destroy(DeleteImageRequest $request, int $product, int $image): JsonResponse
    {
        return $this->respond(function () use ($request, $product, $image): array {
            $data = $request->validated();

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
