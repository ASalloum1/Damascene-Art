<?php

namespace App\Services\Auth;

use Illuminate\Database\ConcurrencyErrorDetector;
use Illuminate\Database\QueryException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class EnsurePortalGrant
{
    public function insideTransaction(Request $request): void
    {
        $scope = $request->attributes->get('portal.scope');
        if (! $scope) {
            return;
        }
        $user = $request->user();
        abort_unless($user && $request->hasSession(), 401);
        try {
            $users = DB::table('users')->where('id', $user->id)->where('session_version', $user->session_version)
                ->whereRaw('LOWER(TRIM(status)) IN (?, ?, ?, ?)', PortalActorAccess::ACTIVE_STATUSES);
            if (DB::connection()->getDriverName() === 'sqlite') {
                $valid = $users->update(['session_version' => DB::raw('session_version')]) === 1;
            } else {
                $valid = $users->lockForUpdate()->first() !== null;
            }
            abort_unless($valid, 401);
            $grant = DB::table(config('session.table'))->where('id', $request->session()->getId())
                ->where('scope', $scope)->where('user_id', $user->id)->where('auth_version', $user->session_version)
                ->where('expires_at', '>', now())
                ->where(fn ($query) => $query->whereNull('absolute_expires_at')->orWhere('absolute_expires_at', '>', now()))
                ->lockForUpdate()->first() !== null;
            abort_unless($grant, 401);
        } catch (QueryException $exception) {
            if ((new ConcurrencyErrorDetector)->causedByConcurrencyError($exception)) {
                throw new HttpResponseException(response()->json(['message' => 'Session storage is busy.'], 503)->header('Retry-After', '1'));
            }
            throw $exception;
        }
    }
}
