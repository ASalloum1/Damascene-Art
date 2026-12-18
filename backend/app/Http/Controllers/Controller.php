<?php

namespace App\Http\Controllers;

use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

abstract class Controller
{
    /**
     * @param  array<string, int|string|null>  $context  safe ids for the error log, never request payloads
     */
    protected function handleRequestFailure(callable $callback, string $fallbackMessage, string $operation, bool $translateHttpExceptions = false, bool $translateModelNotFound = false, array $context = []): JsonResponse
    {
        try {
            return $callback();
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            if ($translateModelNotFound && $exception instanceof ModelNotFoundException) {
                return response()->json([
                    'message' => 'Resource not found.',
                ], 404);
            }

            if ($translateHttpExceptions && $exception instanceof HttpException) {
                return response()->json([
                    'message' => $exception->getMessage(),
                ], $exception->getStatusCode());
            }

            Log::error($operation, [
                ...$context,
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json(['message' => $fallbackMessage], 500);
        }
    }
}
