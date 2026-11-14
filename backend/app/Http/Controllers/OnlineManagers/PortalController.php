<?php

namespace App\Http\Controllers\OnlineManagers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Services\backoffice\BackofficeService;
use App\Services\online\OnlineInventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PortalController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly BackofficeService $backofficeService,
        private readonly OnlineInventoryService $onlineInventoryService,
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

    private function respond(callable $callback, string $message, string $errorMessage): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($callback, $message): JsonResponse {
            return response()->json([
                'message' => $message,
                'data' => $callback(),
            ]);
        }, $errorMessage, $errorMessage, translateHttpExceptions: true);
    }
}
