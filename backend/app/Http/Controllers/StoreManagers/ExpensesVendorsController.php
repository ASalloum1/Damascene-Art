<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreManagers\BranchRequest;
use App\Http\Requests\StoreManagers\StoreExpenseRequest;
use App\Http\Requests\StoreManagers\StoreVendorDiscountRequest;
use App\Http\Requests\StoreManagers\StoreVendorInvoiceRequest;
use App\Http\Requests\StoreManagers\StoreVendorNoteRequest;
use App\Http\Requests\StoreManagers\StoreVendorPaymentRequest;
use App\Http\Requests\StoreManagers\UpdateVendorInvoiceStatusRequest;
use App\Models\Store;
use App\Services\backoffice\ExpensesVendorsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ExpensesVendorsController extends Controller
{
    public function __construct(private readonly ExpensesVendorsService $service) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->service->storeLedger($store), 'Expense and vendor data retrieved successfully.', 'Unable to retrieve expense and vendor data right now.');
    }

    public function storeInvoice(StoreVendorInvoiceRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $store = $this->resolveStore($request);
            $result = $this->service->createVendorInvoice($store, $request->user(), $request->validated());

            return response()->json([
                'message' => 'Vendor invoice recorded successfully.',
                'data' => ['invoice' => $result['invoice']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record vendor invoice right now.', 'ExpensesVendorsController.storeInvoice', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeExpense(StoreExpenseRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $store = $this->resolveStore($request);
            $result = $this->service->createExpense($store, $request->user(), $request->validated());

            return response()->json([
                'message' => 'Store expense recorded successfully.',
                'data' => ['expense' => $result['expense']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record store expense right now.', 'ExpensesVendorsController.storeExpense', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storePayment(StoreVendorPaymentRequest $request, int $invoice): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $invoice): JsonResponse {
            $store = $this->resolveStore($request);
            $result = $this->service->createVendorPayment($store, $invoice, $request->user(), $request->validated(), $request->getPreferredLanguage(['en', 'ar']));

            return response()->json([
                'message' => 'Vendor payment recorded successfully.',
                'data' => ['payment' => $result['payment']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record vendor payment right now.', 'ExpensesVendorsController.storePayment', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeNote(StoreVendorNoteRequest $request, int $invoice): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $invoice): JsonResponse {
            $store = $this->resolveStore($request);
            $result = $this->service->createVendorNote($store, $invoice, $request->user(), $request->validated());

            return response()->json([
                'message' => 'Vendor invoice note recorded successfully.',
                'data' => ['note' => $result['note']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record vendor invoice note right now.', 'ExpensesVendorsController.storeNote', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeDiscount(StoreVendorDiscountRequest $request, int $invoice): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $invoice): JsonResponse {
            $store = $this->resolveStore($request);
            $result = $this->service->createVendorDiscount($store, $invoice, $request->user(), $request->validated(), $request->getPreferredLanguage(['en', 'ar']));

            return response()->json([
                'message' => 'Vendor invoice discount recorded successfully.',
                'data' => ['discount' => $result['discount']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record vendor invoice discount right now.', 'ExpensesVendorsController.storeDiscount', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function updateInvoiceStatus(UpdateVendorInvoiceStatusRequest $request, int $invoice): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $invoice): JsonResponse {
            $store = $this->resolveStore($request);
            $updated = $this->service->updateInvoiceStatus($store, $invoice, $request->user(), $request->validated());

            return response()->json([
                'message' => 'Vendor invoice status updated successfully.',
                'data' => ['invoice' => $updated],
            ]);
        }, 'Unable to update vendor invoice status right now.', 'ExpensesVendorsController.updateInvoiceStatus', translateHttpExceptions: true, translateModelNotFound: true);
    }

    private function respond(Request $request, callable $callback, string $message, string $errorMessage): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $callback, $message): JsonResponse {
            $store = $this->resolveStore($request);

            return response()->json([
                'message' => $message,
                'data' => $callback($store),
            ]);
        }, $errorMessage, 'ExpensesVendorsController.index', translateHttpExceptions: true, translateModelNotFound: true);
    }

    private function resolveStore(Request $request): Store
    {
        $store = $request->user()->storeManager?->store;

        if (! $store) {
            throw new HttpException(403, BranchRequest::NO_STORE);
        }

        return $store;
    }
}
