<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreSpecialOrderRequest;
use App\Services\customers\SpecialOrderService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class SpecialOrderController extends Controller
{
    public function __construct(
        private readonly SpecialOrderService $specialOrderService,
    ) {
    }

    public function store(StoreSpecialOrderRequest $request): JsonResponse
    {
        try {
            $specialOrder = $this->specialOrderService->store(
                $request->user()->customer,
                $request->validated(),
            );

            return response()->json([
                'message' => 'Special order created successfully.',
                'data' => [
                    'special_order' => $specialOrder,
                ],
            ], 201);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Special order store failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to create special order right now.',
            ], 500);
        }
    }
}
