<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Http\Requests\admins\CreateDatabaseTableRequest;
use App\Http\Requests\admins\InsertDatabaseRowRequest;
use App\Services\admins\DatabaseTableService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class DatabaseTableController extends Controller
{
    public function __construct(
        private readonly DatabaseTableService $databaseTableService,
    ) {
    }

    public function index(): JsonResponse
    {
        try {
            $payload = $this->databaseTableService->allTablesWithContent();

            return response()->json([
                'message' => 'Database tables retrieved successfully.',
                'data' => [
                    'table_names' => $payload['table_names'],
                    'tables' => $payload['tables'],
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Database tables retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve database tables right now.',
            ], 500);
        }
    }

    public function store(CreateDatabaseTableRequest $request): JsonResponse
    {
        try {
            $payload = $this->databaseTableService->createTable($request->validated());

            return response()->json([
                'message' => 'Table created successfully.',
                'data' => $payload,
            ], 201);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Database table creation failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to create database table right now.',
            ], 500);
        }
    }

    public function insert(InsertDatabaseRowRequest $request): JsonResponse
    {
        try {
            $payload = $this->databaseTableService->insertRow($request->validated());

            return response()->json([
                'message' => 'Row inserted successfully.',
                'data' => $payload,
            ], 201);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Database row insert failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to insert row right now.',
            ], 500);
        }
    }
}
