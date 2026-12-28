<?php

namespace App\Http\Controllers;

use App\Http\Requests\Treasury\AdjustTreasuryVarianceRequest;
use App\Http\Requests\Treasury\CountOwnTreasuryRequest;
use App\Http\Requests\Treasury\CountStoreTreasuryRequest;
use App\Http\Requests\Treasury\DailyTreasuryRequest;
use App\Http\Requests\Treasury\DepositManagementTreasuryRequest;
use App\Http\Requests\Treasury\FinancialReportRequest;
use App\Http\Requests\Treasury\ListTreasuryCountsRequest;
use App\Http\Requests\Treasury\ManagementTreasuryRequest;
use App\Http\Requests\Treasury\ReverseTreasuryMovementRequest;
use App\Http\Requests\Treasury\SiteCashFundingRequest;
use App\Http\Requests\Treasury\SpendManagementTreasuryRequest;
use App\Http\Requests\Treasury\WithdrawTreasuryRequest;
use App\Services\treasury\FinancialReportService;
use Illuminate\Http\JsonResponse;

class FinancialReportsController extends Controller
{
    public function __construct(private readonly FinancialReportService $service) {}

    public function report(FinancialReportRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $request->validated();

            return response()->json([
                'message' => 'Financial report retrieved successfully.',
                'data' => $this->service->report($request->user(), $data['from'] ?? null, $data['to'] ?? null, isset($data['store_id']) ? (int) $data['store_id'] : null),
            ]);
        }, 'Unable to retrieve financial report right now.', 'FinancialReportsController.report', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function treasury(DailyTreasuryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $request->validated();

            return response()->json([
                'message' => 'Daily treasury retrieved successfully.',
                'data' => $this->service->treasury($request->user(), $data['date'] ?? null, isset($data['store_id']) ? (int) $data['store_id'] : null),
            ]);
        }, 'Unable to retrieve daily treasury right now.', 'FinancialReportsController.treasury', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function managementTreasury(ManagementTreasuryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Management treasury retrieved successfully.',
            'data' => $this->service->managementTreasury($request->user(), $request->integer('page', 1), $request->integer('per_page', 25)),
        ]), 'Unable to retrieve management treasury right now.', 'FinancialReportsController.managementTreasury', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeWithdrawal(WithdrawTreasuryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->service->withdraw($request->user(), $request->validated());

            return response()->json([
                'message' => $result['replayed'] ? 'The original treasury withdrawal was returned.' : 'Treasury withdrawal recorded successfully.',
                'data' => ['withdrawal' => $result['withdrawal']],
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to record treasury withdrawal right now.', 'FinancialReportsController.storeWithdrawal', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeManagementSpending(SpendManagementTreasuryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->service->spendManagementTreasury($request->user(), $request->validated());

            return response()->json([
                'message' => $result['replayed'] ? 'The original management treasury spending was returned.' : 'Management treasury spending recorded successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to record management treasury spending right now.', 'FinancialReportsController.storeManagementSpending', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeManagementDeposit(DepositManagementTreasuryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->service->depositManagementTreasury($request->user(), $request->validated());

            return response()->json([
                'message' => $result['replayed'] ? 'The original management treasury deposit was returned.' : 'Management treasury deposit recorded successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to record management treasury deposit right now.', 'FinancialReportsController.storeManagementDeposit', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeSiteFunding(SiteCashFundingRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->service->fundStoreTreasury($request->user(), $request->validated());

            return response()->json([
                'message' => $result['replayed'] ? 'The original store funding was returned.' : 'Store treasury funded successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to fund the store treasury right now.', 'FinancialReportsController.storeSiteFunding', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeCount(CountOwnTreasuryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Treasury cash count recorded successfully.',
            'data' => $this->service->recordCount($request->user(), (string) $request->validated('actual_amount'), (string) $request->validated('expected_balance')),
        ], 201), 'Unable to record treasury cash count right now.', 'FinancialReportsController.storeCount', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeManagementCount(CountStoreTreasuryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->service->recordManagementCount($request->user(), $request->validated());

            return response()->json([
                'message' => $result['replayed'] ? 'The original treasury cash count was returned.' : 'Treasury cash count recorded successfully.',
                'data' => ['count' => $result['count'], 'replayed' => $result['replayed']],
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to record treasury cash count right now.', 'FinancialReportsController.storeManagementCount', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeVarianceAdjustment(AdjustTreasuryVarianceRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->service->adjustTreasuryVariance($request->user(), $request->validated());

            return response()->json([
                'message' => $result['replayed'] ? 'The original treasury variance adjustment was returned.' : 'Treasury variance adjustment recorded successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to adjust treasury variance right now.', 'FinancialReportsController.storeVarianceAdjustment', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function storeMovementReversal(ReverseTreasuryMovementRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->service->reverseTreasuryMovement($request->user(), $request->validated());

            return response()->json([
                'message' => $result['replayed'] ? 'The original treasury movement reversal was returned.' : 'Treasury movement reversal recorded successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to reverse treasury movement right now.', 'FinancialReportsController.storeMovementReversal', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function counts(ListTreasuryCountsRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $request->validated();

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
