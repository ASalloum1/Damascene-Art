<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Services\treasury\FinancialReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FinancialReportsController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(private readonly FinancialReportService $service) {}

    public function report(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'from' => ['required', 'date_format:Y-m-d'],
                'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
                'store_id' => ['sometimes', 'integer', 'min:1', 'exists:stores,id'],
            ]);

            return response()->json([
                'message' => 'Financial report retrieved successfully.',
                'data' => $this->service->report($request->user(), $data['from'], $data['to'], isset($data['store_id']) ? (int) $data['store_id'] : null),
            ]);
        }, 'Unable to retrieve financial report right now.', 'FinancialReportsController.report', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function treasury(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'date' => ['required', 'date_format:Y-m-d'],
                'store_id' => ['sometimes', 'integer', 'min:1', 'exists:stores,id'],
            ]);

            return response()->json([
                'message' => 'Daily treasury retrieved successfully.',
                'data' => $this->service->treasury($request->user(), $data['date'], isset($data['store_id']) ? (int) $data['store_id'] : null),
            ]);
        }, 'Unable to retrieve daily treasury right now.', 'FinancialReportsController.treasury', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function managementTreasury(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Management treasury retrieved successfully.',
            'data' => $this->service->managementTreasury($request->user()),
        ]), 'Unable to retrieve management treasury right now.', 'FinancialReportsController.managementTreasury', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeWithdrawal(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'store_id' => ['required', 'integer', 'min:1'],
                'mode' => ['required', 'in:full,partial'],
                'amount' => ['required_if:mode,partial', 'prohibited_unless:mode,partial', 'numeric', 'gt:0', 'max:999999999999.99', 'decimal:0,2'],
                'expected_balance' => ['required', 'numeric', 'min:-999999999999.99', 'max:999999999999.99', 'decimal:0,2'],
                'cash_count_id' => ['sometimes', 'nullable', 'integer', 'min:1', 'exists:treasury_cash_counts,id'],
                'actual_amount' => ['prohibited'],
                'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
                'note' => ['sometimes', 'nullable', 'string', 'max:500'],
            ]);

            $result = $this->service->withdraw($request->user(), $data);

            return response()->json([
                'message' => $result['replayed'] ? 'The original treasury withdrawal was returned.' : 'Treasury withdrawal recorded successfully.',
                'data' => ['withdrawal' => $result['withdrawal']],
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to record treasury withdrawal right now.', 'FinancialReportsController.storeWithdrawal', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeCount(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'actual_amount' => ['required', 'numeric', 'min:0', 'max:999999999999.99', 'decimal:0,2'],
                'expected_balance' => ['required', 'numeric', 'min:-999999999999.99', 'max:999999999999.99', 'decimal:0,2'],
            ]);

            return response()->json([
                'message' => 'Treasury cash count recorded successfully.',
                'data' => $this->service->recordCount($request->user(), (string) $data['actual_amount'], (string) $data['expected_balance']),
            ], 201);
        }, 'Unable to record treasury cash count right now.', 'FinancialReportsController.storeCount', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeManagementCount(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'store_id' => ['required', 'integer', 'min:1'],
                'actual_amount' => ['required', 'numeric', 'min:0', 'max:999999999999.99', 'decimal:0,2'],
                'expected_balance' => ['required', 'numeric', 'min:-999999999999.99', 'max:999999999999.99', 'decimal:0,2'],
                'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
            ]);
            $result = $this->service->recordManagementCount($request->user(), $data);

            return response()->json([
                'message' => $result['replayed'] ? 'The original treasury cash count was returned.' : 'Treasury cash count recorded successfully.',
                'data' => ['count' => $result['count'], 'replayed' => $result['replayed']],
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to record treasury cash count right now.', 'FinancialReportsController.storeManagementCount', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function counts(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'from' => ['sometimes', 'date_format:Y-m-d'],
                'to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:from'],
                'store_id' => ['sometimes', 'integer', 'min:1', 'exists:stores,id'],
            ]);

            return response()->json([
                'message' => 'Treasury cash counts retrieved successfully.',
                'data' => $this->service->adminCounts($data['from'] ?? null, $data['to'] ?? null, isset($data['store_id']) ? (int) $data['store_id'] : null),
            ]);
        }, 'Unable to retrieve treasury cash counts right now.', 'FinancialReportsController.counts', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function count(int $count): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Treasury cash count retrieved successfully.',
            'data' => $this->service->adminCount($count),
        ]), 'Unable to retrieve treasury cash count right now.', 'FinancialReportsController.count', translateHttpExceptions: true, translateModelNotFound: true);
    }
}
