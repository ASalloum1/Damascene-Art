<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Http\Requests\admins\CreateStoreManagerRequest;
use App\Http\Resources\Accounts\StoreManagerRecordResource;
use App\Services\admins\StoreManagerService;
use Illuminate\Http\JsonResponse;

class StoreManagerController extends Controller
{
    public function __construct(
        private readonly StoreManagerService $storeManagerService,
    ) {}

    public function store(CreateStoreManagerRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $storeManager = $this->storeManagerService->create($request->validated());

            return response()->json([
                'message' => 'Store manager created successfully.',
                'data' => [
                    'store_manager' => StoreManagerRecordResource::make($storeManager)->resolve(),
                ],
            ], 201);
        }, 'Unable to create store manager right now.', 'Store manager creation failed.');
    }
}
