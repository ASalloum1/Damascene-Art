<?php

namespace App\Http\Controllers\StockTransfers;

use App\Http\Controllers\Controller;
use App\Http\Requests\StockTransfers\ConfirmTransferStepRequest;
use App\Http\Requests\StockTransfers\ListFinishedTransfersRequest;
use App\Http\Requests\StockTransfers\ListTransfersRequest;
use App\Http\Requests\StockTransfers\ResolveLostTransferRequest;
use App\Http\Requests\StockTransfers\StoreBranchTransferRequest;
use App\Http\Requests\StockTransfers\StoreTransferRequest;
use App\Http\Requests\StockTransfers\TransferQuantityRequest;
use App\Services\inventory\StockTransferService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StockTransferController extends Controller
{
    public function __construct(private readonly StockTransferService $stockTransferService) {}

    public function managerIndex(ListTransfersRequest $request): JsonResponse
    {
        return $this->respond($request, fn (): array => $this->stockTransferService->managerIndex($request->user(), $request->boolean('open')), 'Transfers retrieved successfully.', 'Unable to retrieve transfers right now.');
    }

    public function adminIndex(ListTransfersRequest $request): JsonResponse
    {
        return $this->respond($request, fn (): array => $this->stockTransferService->adminIndex($request->user(), $request->boolean('open')), 'Transfers retrieved successfully.', 'Unable to retrieve transfers right now.');
    }

    public function finished(ListFinishedTransfersRequest $request): JsonResponse
    {
        return $this->respond($request, fn (): array => $this->stockTransferService->finished($request->user(), $request->validated()), 'Finished transfers retrieved successfully.', 'Unable to retrieve transfers right now.');
    }

    public function managerStore(StoreBranchTransferRequest $request): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'transfer' => $this->stockTransferService->createForManager($request->user(), $request->validated()),
        ], 'Transfer created successfully.', 'Unable to create transfer right now.', 201);
    }

    public function adminStore(StoreTransferRequest $request): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'transfer' => $this->stockTransferService->createForAdmin($request->user(), $request->validated()),
        ], 'Transfer created successfully.', 'Unable to create transfer right now.', 201);
    }

    public function ship(ConfirmTransferStepRequest $request, int $transfer): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'transfer' => $this->stockTransferService->ship($request->user(), $transfer, $request->validated('idempotency_key')),
        ], 'Transfer shipment confirmed successfully.', 'Unable to confirm transfer shipment right now.');
    }

    public function receive(TransferQuantityRequest $request, int $transfer): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'transfer' => $this->stockTransferService->receive($request->user(), $transfer, (int) $request->validated('quantity'), $request->validated('idempotency_key')),
        ], 'Transfer receipt confirmed successfully.', 'Unable to confirm transfer receipt right now.');
    }

    public function reportFound(TransferQuantityRequest $request, int $transfer): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'transfer' => $this->stockTransferService->reportFound($request->user(), $transfer, (int) $request->validated('quantity'), $request->validated('idempotency_key')),
        ], 'Found stock reported successfully.', 'Unable to report found stock right now.');
    }

    public function resolveFound(TransferQuantityRequest $request, int $transfer): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'transfer' => $this->stockTransferService->resolveFound($request->user(), $transfer, (int) $request->validated('quantity'), $request->validated('idempotency_key')),
        ], 'Found stock resolved successfully.', 'Unable to resolve found stock right now.');
    }

    public function resolveLost(ResolveLostTransferRequest $request, int $transfer): JsonResponse
    {
        return $this->respond($request, fn (): array => ['transfer' => $this->stockTransferService->resolveLost(
            $request->user(),
            $transfer,
            (int) $request->validated('quantity'),
            $request->validated('reason'),
            $request->validated('idempotency_key'),
        )], 'Lost stock resolved successfully.', 'Unable to resolve lost stock right now.');
    }

    public function cancel(ConfirmTransferStepRequest $request, int $transfer): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'transfer' => $this->stockTransferService->cancel($request->user(), $transfer, $request->validated('idempotency_key')),
        ], 'Transfer cancelled successfully.', 'Unable to cancel the transfer right now.');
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
