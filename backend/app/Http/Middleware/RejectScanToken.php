<?php

namespace App\Http\Middleware;

use App\Services\Auth\PortalActorAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RejectScanToken
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user() || ! PortalActorAccess::isActive($request->user())) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $token = $request->user()?->currentAccessToken();

        if ($token && in_array('pos:scan', $token->abilities ?? [], true)) {
            return response()->json(['message' => 'This token is not allowed for this action.'], 403);
        }

        return $next($request);
    }
}
