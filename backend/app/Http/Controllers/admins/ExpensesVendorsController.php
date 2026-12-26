<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Http\Requests\admins\CorrectCourierPaymentRequest;
use App\Http\Requests\admins\CorrectExpenseRequest;
use App\Http\Requests\admins\CorrectVendorDiscountRequest;
use App\Http\Requests\admins\CorrectVendorNoteRequest;
use App\Http\Requests\admins\CorrectVendorPaymentRequest;
use App\Http\Requests\admins\ListExpensesRequest;
use App\Models\OrderRefusal;
use App\Services\backoffice\ExpensesVendorsService;
use Illuminate\Http\JsonResponse;

class ExpensesVendorsController extends Controller
{
    public function __construct(private readonly ExpensesVendorsService $service) {}

    public function index(ListExpensesRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $filters = $request->validated();

            return response()->json([
                'message' => 'Expense and vendor data retrieved successfully.',
                'data' => $this->service->adminLedger(isset($filters['store_id']) ? (int) $filters['store_id'] : null),
            ]);
        }, 'Unable to retrieve expense and vendor data right now.', 'ExpensesVendorsController.index', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function correctCourierPayment(CorrectCourierPaymentRequest $request, int $refusal): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $refusal): JsonResponse {
            $expense = $this->service->correctCourierPayment(OrderRefusal::findOrFail($refusal), $request->user(), [
                'amount' => $request->validated('courier_paid'), 'reason' => $request->validated('reason'),
            ]);

            return response()->json([
                'message' => 'Courier payment corrected successfully.',
                'data' => ['expense' => $expense],
            ]);
        }, 'Unable to correct courier payment right now.', 'ExpensesVendorsController.correctCourierPayment', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function correctExpense(CorrectExpenseRequest $request, int $expense): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Store expense corrected successfully.',
            'data' => ['expense' => $this->service->correctExpense($request->expense(), $request->user(), $request->validated())],
        ]), 'Unable to correct store expense right now.', 'ExpensesVendorsController.correctExpense', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function correctVendorPayment(CorrectVendorPaymentRequest $request, int $payment): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Vendor payment corrected successfully.',
            'data' => ['payment' => $this->service->correctVendorPayment($payment, $request->user(), $request->validated())],
        ]), 'Unable to correct vendor payment right now.', 'ExpensesVendorsController.correctVendorPayment', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function correctVendorDiscount(CorrectVendorDiscountRequest $request, int $discount): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Vendor invoice discount corrected successfully.',
            'data' => ['discount' => $this->service->correctVendorDiscount($discount, $request->user(), $request->validated(), $request->getPreferredLanguage(['en', 'ar']))],
        ]), 'Unable to correct vendor invoice discount right now.', 'ExpensesVendorsController.correctVendorDiscount', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function correctVendorNote(CorrectVendorNoteRequest $request, int $note): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Vendor invoice note corrected successfully.',
            'data' => ['note' => $this->service->correctVendorNote($note, $request->user(), $request->validated())],
        ]), 'Unable to correct vendor invoice note right now.', 'ExpensesVendorsController.correctVendorNote', translateHttpExceptions: true, translateModelNotFound: true);
    }
}
