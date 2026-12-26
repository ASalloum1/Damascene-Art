<?php

namespace App\Http;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Throwable;

/** The answer and the log line for a request that broke. */
class RequestFailure
{
    /**
     * Logs where it broke, never the exception's text: a failed query carries the values it was sent.
     *
     * @param  array<string, int|string|null>  $context  safe ids for the error log, never request payloads
     */
    public static function answer(Throwable $exception, string $message, string $operation, array $context = []): JsonResponse
    {
        Log::error($operation, [
            ...$context,
            'exception_class' => $exception::class,
            'file' => $exception->getFile(),
            'line' => $exception->getLine(),
        ]);

        return response()->json(['message' => $message], 500);
    }
}
