<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class PortalCsrf
{
    public function handle(Request $request, Closure $next, string $scope): Response
    {
        if (in_array($request->method(), ['GET', 'HEAD', 'OPTIONS'], true)
            || ($request->bearerToken() && ! $request->attributes->has('portal.scope'))) {
            return $next($request);
        }

        $token = null;
        $encrypter = app('encrypter');
        try {
            $header = $request->header('X-XSRF-TOKEN');
            if (is_string($header)) {
                $token = CookieValuePrefix::validate(
                    'XSRF-'.strtoupper($scope),
                    $encrypter->decrypt($header, false),
                    $encrypter->getAllKeys(),
                );
            }
        } catch (DecryptException) {
            // Invalid headers are reported as CSRF mismatches.
        }

        $sessionToken = $request->hasSession() ? $request->session()->token() : null;
        if (! is_string($token) || ! is_string($sessionToken) || ! hash_equals($sessionToken, $token)) {
            return response()->json(['message' => 'CSRF token mismatch.', 'code' => 'csrf_mismatch'], 419);
        }

        return $next($request);
    }
}
