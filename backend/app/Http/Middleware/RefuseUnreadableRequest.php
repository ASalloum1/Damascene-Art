<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use ReflectionNamedType;
use Symfony\Component\HttpFoundation\Response;

/** An address that no route of the API can read is refused here once, before it breaks a route or its checks (#419). */
class RefuseUnreadableRequest
{
    /**
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        if ($this->namesNoNumber($request)) {
            return response()->json(['message' => 'Resource not found.'], 404);
        }
        $errors = [];
        foreach ($request->query() as $field => $value) {
            $name = str_replace('_', ' ', $field);
            if (is_array($value)) { // no route takes a list in its address
                $errors[$field] = [trans('validation.string', ['attribute' => $name])];
            } elseif (str_contains((string) $value, "\0")) { // PHP's dates break on it
                $errors[$field] = ["The $name field must not contain a null byte."];
            }
        }

        return $errors === [] ? $next($request) : response()->json([
            'message' => 'Validation failed.',
            'errors' => $errors,
        ], 422);
    }

    /** Whether the address has a word, or more digits than a number holds, where the route wants a number. */
    private function namesNoNumber(Request $request): bool
    {
        foreach ($request->route()->signatureParameters() as $parameter) {
            $value = $request->route($parameter->getName());
            if ($parameter->getType() instanceof ReflectionNamedType && $parameter->getType()->getName() === 'int'
                && $value !== null && filter_var($value, FILTER_VALIDATE_INT) === false) {
                return true;
            }
        }

        return false;
    }
}
