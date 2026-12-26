<?php

namespace App\Exceptions;

use Illuminate\Http\Exceptions\HttpResponseException;

/**
 * A request about a restoration that cannot be done, answered with a code for the page and a
 * sentence in the customer's language (lang/<language>/restorations.php holds one per code).
 */
class RestorationRefused extends HttpResponseException
{
    /**
     * @param  array<string, int|string>  $values  the numbers in the sentence
     * @param  array<string, int|string>  $headers
     */
    public function __construct(public readonly string $errorCode, int $status, array $values = [], array $headers = [])
    {
        parent::__construct(response()->json([
            'error_code' => $errorCode,
            'message' => trans('restorations.'.$errorCode, $values, request()->getPreferredLanguage(['ar', 'en'])),
        ], $status, $headers));
    }
}
