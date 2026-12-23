<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Services\backoffice\ExpensesVendorsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ExpensesVendorsController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(private readonly ExpensesVendorsService $service) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->service->storeLedger($store), 'Expense and vendor data retrieved successfully.', 'Unable to retrieve expense and vendor data right now.');
    }

    public function storeInvoice(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $store = $this->resolveStore($request);
            $data = $this->validateApiRequest($request, [
                'request_key' => ['required', 'uuid'],
                'vendor_name' => ['required', 'string', 'max:255'],
                'total_amount' => ['required', 'numeric', 'min:0.01', 'max:999999999999.99', 'decimal:0,2'],
                'received_note' => ['nullable', 'string', 'max:10000'],
            ]);

            $result = $this->service->createVendorInvoice($store, $request->user(), $data);

            return response()->json([
                'message' => 'Vendor invoice recorded successfully.',
                'data' => ['invoice' => $result['invoice']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record vendor invoice right now.', 'ExpensesVendorsController.storeInvoice', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeExpense(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $store = $this->resolveStore($request);
            $data = $this->validateApiRequest($request, [
                'request_key' => ['required', 'uuid'],
                'description' => ['required', 'string', 'max:255'],
                'category' => ['required', 'in:supplies,staff,transport,misc'],
                'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999999.99', 'decimal:0,2'],
            ]);
            $result = $this->service->createExpense($store, $request->user(), $data);

            return response()->json([
                'message' => 'Store expense recorded successfully.',
                'data' => ['expense' => $result['expense']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record store expense right now.', 'ExpensesVendorsController.storeExpense', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storePayment(Request $request, int $invoice): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $invoice): JsonResponse {
            $store = $this->resolveStore($request);
            $data = $this->validateApiRequest($request, [
                'request_key' => ['required', 'uuid'],
                'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999999.99', 'decimal:0,2'],
                'note' => ['nullable', 'string', 'max:10000'],
            ]);
            $result = $this->service->createVendorPayment($store, $invoice, $request->user(), $data, $request->getPreferredLanguage(['en', 'ar']));

            return response()->json([
                'message' => 'Vendor payment recorded successfully.',
                'data' => ['payment' => $result['payment']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record vendor payment right now.', 'ExpensesVendorsController.storePayment', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeNote(Request $request, int $invoice): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $invoice): JsonResponse {
            $store = $this->resolveStore($request);
            $data = $this->validateApiRequest($request, [
                'request_key' => ['required', 'uuid'],
                'body' => ['required', 'string', 'max:10000'],
            ]);
            $result = $this->service->createVendorNote($store, $invoice, $request->user(), $data);

            return response()->json([
                'message' => 'Vendor invoice note recorded successfully.',
                'data' => ['note' => $result['note']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record vendor invoice note right now.', 'ExpensesVendorsController.storeNote', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeDiscount(Request $request, int $invoice): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $invoice): JsonResponse {
            $store = $this->resolveStore($request);
            $data = $this->validateApiRequest($request, [
                'request_key' => ['required', 'uuid'],
                'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999999.99', 'decimal:0,2'],
                'reason' => ['required', 'string', 'max:10000'],
            ]);
            $result = $this->service->createVendorDiscount($store, $invoice, $request->user(), $data, $request->getPreferredLanguage(['en', 'ar']));

            return response()->json([
                'message' => 'Vendor invoice discount recorded successfully.',
                'data' => ['discount' => $result['discount']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to record vendor invoice discount right now.', 'ExpensesVendorsController.storeDiscount', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function updateInvoiceStatus(Request $request, int $invoice): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $invoice): JsonResponse {
            $store = $this->resolveStore($request);
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'in:open,on_hold,closed'],
                'hold_reason' => ['required_if:status,on_hold', 'nullable', 'string', 'max:10000'],
            ]);
            $updated = $this->service->updateInvoiceStatus($store, $invoice, $request->user(), $data);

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
            throw new HttpException(403, 'This store manager is not assigned to a store.');
        }

        return $store;
    }
}
