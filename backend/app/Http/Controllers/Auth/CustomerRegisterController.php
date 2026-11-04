<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerRegisterRequest;
use App\Services\Auth\CustomerRegisterService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Throwable;

class CustomerRegisterController extends Controller
{
    public function __construct(
        private readonly CustomerRegisterService $customerRegisterService,
    ) {
    }

    public function store(CustomerRegisterRequest $request): JsonResponse
    {
        try {
            $customer = $this->customerRegisterService->register($request->validated());

            return response()->json([
                'message' => 'Customer registered successfully.',
                'data' => [
                    'customer' => $customer,
                ],
            ], 201);
        } catch (Throwable $exception) {
            Log::error('Customer registration failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to register customer right now.',
            ], 500);
        }
    }
}
