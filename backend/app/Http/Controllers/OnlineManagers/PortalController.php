<?php

namespace App\Http\Controllers\OnlineManagers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\ProductRequestService;
use App\Services\online\OnlineInventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PortalController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly BackofficeService $backofficeService,
        private readonly OnlineInventoryService $onlineInventoryService,
        private readonly ProductRequestService $productRequestService,
    ) {}

    public function profile(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'profile' => $this->backofficeService->profile($request->user()),
        ], 'Profile retrieved successfully.', 'Unable to retrieve profile right now.');
    }

    public function products(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'sources' => $this->onlineInventoryService->managerSources(),
            'products' => $this->onlineInventoryService->managerProducts(),
        ], 'Products retrieved successfully.', 'Unable to retrieve products right now.');
    }

    public function productRequests(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'requests' => $this->productRequestService->requests($request->query()),
        ], 'Product requests retrieved successfully.', 'Unable to retrieve product requests right now.');
    }

    public function reviewProductRequest(Request $request, int $productRequest): JsonResponse
    {
        return $this->respond(function () use ($request, $productRequest): array {
            $data = $this->validateApiRequest($request, [
                'decision' => ['required', 'in:approve,edit,link,reject'],
                'linked_product_id' => ['nullable', 'required_if:decision,link', 'integer', 'exists:products,id'],
                'rejection_reason' => ['nullable', 'required_if:decision,reject', 'string', 'max:2000'],
                'name' => ['sometimes', 'string', 'max:255'],
                'details' => ['sometimes', 'nullable', 'string', 'max:10000'],
                'price' => ['sometimes', 'numeric', 'min:0'],
                'image' => ['sometimes', 'image', 'mimes:jpeg,jpg,png,webp', 'max:10240'],
            ]);

            return [
                'request' => $this->productRequestService->review($request->user(), $productRequest, $data, $request->file('image')),
            ];
        }, 'Product request reviewed successfully.', 'Unable to review product request right now.');
    }

    public function directAddProductRequest(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'product_id' => ['nullable', 'integer', 'exists:products,id'],
                'quantity' => ['required', 'integer', 'min:1'],
                'name' => ['nullable', 'required_without:product_id', 'string', 'max:255'],
                'details' => ['nullable', 'required_without:product_id', 'string', 'max:10000'],
                'price' => ['nullable', 'required_without:product_id', 'numeric', 'min:0'],
                'image' => ['nullable', 'required_without:product_id', 'image', 'mimes:jpeg,jpg,png,webp', 'max:10240'],
            ]);
            $store = Store::query()->where('system_key', 'online-store')->firstOrFail();

            return [
                'request' => $this->productRequestService->directAdd($request->user(), $store, $data, $request->file('image')),
            ];
        }, 'Stock added successfully.', 'Unable to add stock right now.', 201);
    }

    public function updateSourceStatus(Request $request, int $store): JsonResponse
    {
        return $this->respond(function () use ($request, $store): array {
            $data = $this->validateApiRequest($request, [
                'enabled' => ['required', 'boolean'],
            ]);

            return [
                'source' => $this->onlineInventoryService->setSourceEnabled($store, (bool) $data['enabled']),
            ];
        }, 'Source status updated successfully.', 'Unable to update source status right now.');
    }

    public function updateSourceOrder(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'store_ids' => ['required', 'array', 'min:1'],
                'store_ids.*' => ['required', 'integer', 'distinct', 'exists:stores,id'],
            ]);

            return [
                'sources' => $this->onlineInventoryService->setSourceOrder($data['store_ids']),
            ];
        }, 'Source order updated successfully.', 'Unable to update source order right now.');
    }

    public function updateProductSource(Request $request, int $product, int $store): JsonResponse
    {
        return $this->respond(function () use ($request, $product, $store): array {
            $data = $this->validateApiRequest($request, [
                'visible' => ['required', 'boolean'],
            ]);

            return [
                'source' => $this->onlineInventoryService->setProductSourceVisible($product, $store, (bool) $data['visible']),
            ];
        }, 'Product source updated successfully.', 'Unable to update product source right now.');
    }

    private function respond(callable $callback, string $message, string $errorMessage, int $status = 200): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($callback, $message, $status): JsonResponse {
            return response()->json([
                'message' => $message,
                'data' => $callback(),
            ], $status);
        }, $errorMessage, $errorMessage, translateHttpExceptions: true);
    }
}
