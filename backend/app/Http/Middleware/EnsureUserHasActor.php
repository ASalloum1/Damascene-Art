<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserHasActor
{
    /**
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next, string $actor): Response
    {
        $user = $request->user();

        if ($actor === 'staff' && in_array($user?->type, ['admin', 'store-manager', 'online-manager'], true)) {
            $actor = $user->type;
        }

        if (! $user || $user->type !== $actor) {
            return response()->json([
                'message' => 'This action is not allowed for your account type.',
            ], 403);
        }

        $relation = match ($actor) {
            'admin' => 'admin',
            'customers' => 'customer',
            'store-manager' => 'storeManager',
            'online-manager' => 'storeManager',
            default => null,
        };

        if (! $relation || ! $user->{$relation}()->exists()) {
            return response()->json([
                'message' => 'This actor account is not configured correctly.',
            ], 403);
        }

        if ($actor === 'online-manager' && ! $user->storeManager()
            ->whereHas('store', fn ($query) => $query->where('system_key', 'online-store'))
            ->exists()) {
            return response()->json([
                'message' => 'This actor account is not configured correctly.',
            ], 403);
        }

        return $next($request);
    }
}
