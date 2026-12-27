<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreSpecialOrderRequest;
use App\Services\customers\SpecialOrderService;
use App\Services\restorations\RestorationRequestPictures;
use App\Support\SpecialOrderPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SpecialOrderController extends Controller
{
    public function __construct(
        private readonly SpecialOrderService $specialOrderService,
        private readonly RestorationRequestPictures $pictures,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $orders = $this->specialOrderService->listFor($request->user()->customer);

            return response()->json([
                'message' => 'Special orders retrieved successfully.',
                'data' => [
                    'special_orders' => $orders->map(fn ($order): array => SpecialOrderPresenter::forCustomer($order))->values()->all(),
                ],
            ]);
        }, 'Unable to retrieve special orders right now.', 'Customer special orders retrieval failed.');
    }

    public function show(Request $request, int $specialOrder): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $specialOrder): JsonResponse {
            $order = $this->specialOrderService->findFor($request->user()->customer, $specialOrder);

            return response()->json([
                'message' => 'Special order retrieved successfully.',
                'data' => [
                    'special_order' => SpecialOrderPresenter::forCustomer($order),
                ],
            ]);
        }, 'Unable to retrieve special order right now.', 'Customer special order retrieval failed.', translateHttpExceptions: true);
    }

    /** A picture of the customer's own restoration request (#415), through this session; there is no public address. */
    public function picture(Request $request, int $specialOrder, string $kind): Response
    {
        return $this->pictures->response($this->specialOrderService->findFor($request->user()->customer, $specialOrder), $kind);
    }

    public function store(StoreSpecialOrderRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $specialOrder = $this->specialOrderService->store(
                $request->user()->customer,
                $request->validated(),
            );

            return response()->json([
                'message' => 'Special order created successfully.',
                'data' => [
                    'special_order' => SpecialOrderPresenter::forCustomer($specialOrder),
                ],
            ], 201);
        }, 'Unable to create special order right now.', 'Special order store failed.');
    }
}
