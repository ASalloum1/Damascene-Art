<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Services\backoffice\ExpensesVendorsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExpensesVendorsController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(private readonly ExpensesVendorsService $service) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $filters = $this->validateApiRequest($request, [
                'store_id' => ['sometimes', 'integer', 'exists:stores,id'],
            ]);

            return response()->json([
                'message' => 'Expense and vendor data retrieved successfully.',
                'data' => $this->service->adminLedger(isset($filters['store_id']) ? (int) $filters['store_id'] : null),
            ]);
        }, 'Unable to retrieve expense and vendor data right now.', 'ExpensesVendorsController.index', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function correctExpense(Request $request, int $expense): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $expense): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'description' => ['required', 'string', 'max:255'],
                'category' => ['required', 'in:supplies,staff,transport,misc'],
                'order_number' => ['missing'],
                'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999999.99', 'decimal:0,2'],
                'reason' => ['required', 'string', 'max:10000'],
            ]);

            return response()->json([
                'message' => 'Store expense corrected successfully.',
                'data' => ['expense' => $this->service->correctExpense($expense, $request->user(), $data)],
            ]);
        }, 'Unable to correct store expense right now.', 'ExpensesVendorsController.correctExpense', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function correctVendorPayment(Request $request, int $payment): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $payment): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999999.99', 'decimal:0,2'],
                'note' => ['nullable', 'string', 'max:10000'],
                'reason' => ['required', 'string', 'max:10000'],
            ]);

            return response()->json([
                'message' => 'Vendor payment corrected successfully.',
                'data' => ['payment' => $this->service->correctVendorPayment($payment, $request->user(), $data)],
            ]);
        }, 'Unable to correct vendor payment right now.', 'ExpensesVendorsController.correctVendorPayment', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function correctVendorNote(Request $request, int $note): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $note): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'body' => ['required', 'string', 'max:10000'],
                'reason' => ['required', 'string', 'max:10000'],
            ]);

            return response()->json([
                'message' => 'Vendor invoice note corrected successfully.',
                'data' => ['note' => $this->service->correctVendorNote($note, $request->user(), $data)],
            ]);
        }, 'Unable to correct vendor invoice note right now.', 'ExpensesVendorsController.correctVendorNote', translateHttpExceptions: true, translateModelNotFound: true);
    }
}
