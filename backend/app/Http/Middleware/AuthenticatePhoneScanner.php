<?php

namespace App\Http\Middleware;

use App\Services\Auth\PortalActorAccess;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

class AuthenticatePhoneScanner
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken() ? PersonalAccessToken::findToken($request->bearerToken()) : null;
        $user = $token?->tokenable;
        $device = $token ? DB::table('pos_phone_devices')->where('token_id', $token->id)->where('expires_at', '>', now())->first() : null;
        if (! $device || ! $user || $user->type !== 'store-manager' || ! PortalActorAccess::isActive($user)
            || $token->abilities !== ['pos:scan'] || ! $token->expires_at || $token->expires_at->isPast()
            || (int) $device->user_id !== (int) $user->id
            || (int) $user->storeManager?->store?->id !== (int) $device->store_id) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $request->attributes->set('phone.device', $device);
        $request->attributes->set('phone.token', $token);

        return $next($request);
    }
}
