<?php

namespace App\Http\Middleware;

use App\Services\Auth\PortalActorAccess;
use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\TransientToken;
use Symfony\Component\HttpFoundation\Response;

class RejectScanToken
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user() || ! PortalActorAccess::isActive($request->user())) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $token = $request->user()->currentAccessToken();

        // Browser APIs authenticate with the scoped cookie session, which
        // Sanctum represents as a transient token. Persisted personal access
        // tokens, including scanner grants and historical browser grants,
        // belong to non-browser clients and must not authorize these routes.
        if ($token !== null && ! $token instanceof TransientToken) {
            return response()->json(['message' => 'This token is not allowed for this action.'], 403);
        }

        return $next($request);
    }
}
