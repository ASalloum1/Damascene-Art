<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Http\Requests\admins\CreateStoreManagerRequest;
use App\Services\admins\StoreManagerService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class StoreManagerController extends Controller
{
    public function __construct(
        private readonly StoreManagerService $storeManagerService,
    ) {
    }

    public function store(CreateStoreManagerRequest $request): JsonResponse
    {
        try {
            $storeManager = $this->storeManagerService->create($request->validated());

            return response()->json([
                'message' => 'Store manager created successfully.',
                'data' => [
                    'store_manager' => $storeManager,
                ],
            ], 201);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Store manager creation failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to create store manager right now.',
            ], 500);
        }
    }
}
