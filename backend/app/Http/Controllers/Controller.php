<?php

namespace App\Http\Controllers;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

abstract class Controller
{
    protected function handleRequestFailure(callable $callback, string $fallbackMessage, string $operation, bool $translateHttpExceptions = false): JsonResponse
    {
        try {
            return $callback();
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            if ($translateHttpExceptions && $exception instanceof HttpException) {
                return response()->json([
                    'message' => $exception->getMessage(),
                ], $exception->getStatusCode());
            }

            Log::error($operation, [
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json(['message' => $fallbackMessage], 500);
        }
    }
}
