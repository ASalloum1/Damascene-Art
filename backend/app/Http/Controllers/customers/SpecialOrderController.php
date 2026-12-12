<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreSpecialOrderRequest;
use App\Services\customers\SpecialOrderService;
use App\Support\SpecialOrderPresenter;
use Illuminate\Http\JsonResponse;

class SpecialOrderController extends Controller
{
    public function __construct(
        private readonly SpecialOrderService $specialOrderService,
    ) {}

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
