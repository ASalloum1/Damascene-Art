<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerRegisterRequest;
use App\Services\Auth\CustomerRegisterService;
use Illuminate\Http\JsonResponse;

class CustomerRegisterController extends Controller
{
    public function __construct(
        private readonly CustomerRegisterService $customerRegisterService,
    ) {
    }

    public function store(CustomerRegisterRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $customer = $this->customerRegisterService->register($request->validated());

            return response()->json([
                'message' => 'Customer registered successfully.',
                'data' => [
                    'customer' => $customer,
                ],
            ], 201);
        }, 'Unable to register customer right now.', 'Customer registration failed.');
    }
}
