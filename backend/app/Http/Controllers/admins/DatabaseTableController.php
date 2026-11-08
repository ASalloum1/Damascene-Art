<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Http\Requests\admins\CreateDatabaseTableRequest;
use App\Http\Requests\admins\InsertDatabaseRowRequest;
use App\Services\admins\DatabaseTableService;
use Illuminate\Http\JsonResponse;

class DatabaseTableController extends Controller
{
    public function __construct(
        private readonly DatabaseTableService $databaseTableService,
    ) {
    }

    public function index(): JsonResponse
    {
        return $this->handleRequestFailure(function (): JsonResponse {
            $payload = $this->databaseTableService->allTablesWithContent();

            return response()->json([
                'message' => 'Database tables retrieved successfully.',
                'data' => [
                    'table_names' => $payload['table_names'],
                    'tables' => $payload['tables'],
                ],
            ]);
        }, 'Unable to retrieve database tables right now.', 'Database tables retrieval failed.');
    }

    public function store(CreateDatabaseTableRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $payload = $this->databaseTableService->createTable($request->validated());

            return response()->json([
                'message' => 'Table created successfully.',
                'data' => $payload,
            ], 201);
        }, 'Unable to create database table right now.', 'Database table creation failed.');
    }

    public function insert(InsertDatabaseRowRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $payload = $this->databaseTableService->insertRow($request->validated());

            return response()->json([
                'message' => 'Row inserted successfully.',
                'data' => $payload,
            ], 201);
        }, 'Unable to insert row right now.', 'Database row insert failed.');
    }
}
