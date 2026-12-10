<?php

namespace App\Http\Controllers\StockTransfers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Services\inventory\StockTransferService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StockTransferController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(private readonly StockTransferService $stockTransferService) {}

    public function managerIndex(Request $request): JsonResponse
    {
        return $this->respond($request, fn (): array => $this->stockTransferService->managerIndex($request->user()), 'Transfers retrieved successfully.', 'Unable to retrieve transfers right now.');
    }

    public function adminIndex(Request $request): JsonResponse
    {
        return $this->respond($request, fn (): array => $this->stockTransferService->adminIndex($request->user()), 'Transfers retrieved successfully.', 'Unable to retrieve transfers right now.');
    }

    public function managerStore(Request $request): JsonResponse
    {
        return $this->respond($request, function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'to_store_id' => ['required', 'integer', 'exists:stores,id'],
                'product_id' => ['required', 'integer', 'exists:products,id'],
                'quantity' => ['required', 'integer', 'min:1'],
            ]);

            return ['transfer' => $this->stockTransferService->createForManager($request->user(), $data)];
        }, 'Transfer created successfully.', 'Unable to create transfer right now.', 201);
    }

    public function adminStore(Request $request): JsonResponse
    {
        return $this->respond($request, function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'from_store_id' => ['required', 'integer', 'exists:stores,id'],
                'to_store_id' => ['required', 'integer', 'exists:stores,id'],
                'product_id' => ['required', 'integer', 'exists:products,id'],
                'quantity' => ['required', 'integer', 'min:1'],
            ]);

            return ['transfer' => $this->stockTransferService->createForAdmin($request->user(), $data)];
        }, 'Transfer created successfully.', 'Unable to create transfer right now.', 201);
    }

    public function ship(Request $request, int $transfer): JsonResponse
    {
        return $this->respond($request, function () use ($request, $transfer): array {
            $data = $this->validateApiRequest($request, [
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);

            return ['transfer' => $this->stockTransferService->ship($request->user(), $transfer, $data['idempotency_key'])];
        }, 'Transfer shipment confirmed successfully.', 'Unable to confirm transfer shipment right now.');
    }

    public function receive(Request $request, int $transfer): JsonResponse
    {
        return $this->respond($request, function () use ($request, $transfer): array {
            $data = $this->validateApiRequest($request, [
                'quantity' => ['required', 'integer', 'min:1'],
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);

            return ['transfer' => $this->stockTransferService->receive($request->user(), $transfer, (int) $data['quantity'], $data['idempotency_key'])];
        }, 'Transfer receipt confirmed successfully.', 'Unable to confirm transfer receipt right now.');
    }

    public function reportFound(Request $request, int $transfer): JsonResponse
    {
        return $this->respond($request, function () use ($request, $transfer): array {
            $data = $this->validateApiRequest($request, [
                'quantity' => ['required', 'integer', 'min:1'],
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);

            return ['transfer' => $this->stockTransferService->reportFound($request->user(), $transfer, (int) $data['quantity'], $data['idempotency_key'])];
        }, 'Found stock reported successfully.', 'Unable to report found stock right now.');
    }

    public function resolveFound(Request $request, int $transfer): JsonResponse
    {
        return $this->respond($request, function () use ($request, $transfer): array {
            $data = $this->validateApiRequest($request, [
                'quantity' => ['required', 'integer', 'min:1'],
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);

            return ['transfer' => $this->stockTransferService->resolveFound($request->user(), $transfer, (int) $data['quantity'], $data['idempotency_key'])];
        }, 'Found stock resolved successfully.', 'Unable to resolve found stock right now.');
    }

    public function resolveLost(Request $request, int $transfer): JsonResponse
    {
        return $this->respond($request, function () use ($request, $transfer): array {
            $data = $this->validateApiRequest($request, [
                'quantity' => ['required', 'integer', 'min:1'],
                'reason' => ['required', 'string', 'max:2000'],
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);

            return ['transfer' => $this->stockTransferService->resolveLost(
                $request->user(),
                $transfer,
                (int) $data['quantity'],
                $data['reason'],
                $data['idempotency_key'],
            )];
        }, 'Lost stock resolved successfully.', 'Unable to resolve lost stock right now.');
    }

    public function cancel(Request $request, int $transfer): JsonResponse
    {
        return $this->respond($request, function () use ($request, $transfer): array {
            $data = $this->validateApiRequest($request, [
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);

            return ['transfer' => $this->stockTransferService->cancel($request->user(), $transfer, $data['idempotency_key'])];
        }, 'Transfer cancelled successfully.', 'Unable to cancel the transfer right now.');
    }

    private function respond(
        Request $request,
        callable $callback,
        string $message,
        string $errorMessage,
        int $status = 200,
    ): JsonResponse {
        return $this->handleRequestFailure(function () use ($callback, $message, $status): JsonResponse {
            return response()->json([
                'message' => $message,
                'data' => $callback(),
            ], $status);
        }, $errorMessage, $errorMessage, translateHttpExceptions: true, translateModelNotFound: true);
    }
}
