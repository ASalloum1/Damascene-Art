<?php

namespace App\Services\Auth;

use Closure;
use Illuminate\Database\ConcurrencyErrorDetector;
use Illuminate\Database\QueryException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

class EnsurePortalGrant
{
    /** SQLite only: how long `save` goes on trying while it is busy with others. */
    private const PATIENCE_SECONDS = 5;

    /**
     * Saves what a request has waited for with no transaction open (BootstrapPortalSession::COMMITS_ITSELF), in a short
     * one of its own that first checks again that the person may (ADR 0014). What it saves can be paid for already, so
     * somebody else's write or a long page does not cost the person the answer.
     *
     * @template T
     *
     * @param  Closure(): T  $write
     * @return T
     */
    public function save(Request $request, Closure $write): mixed
    {
        $until = microtime(true) + self::PATIENCE_SECONDS;
        while (true) {
            try {
                return DB::transaction(function () use ($request, $write): mixed {
                    $this->insideTransaction($request);

                    return $write();
                });
            } catch (Throwable $exception) {
                // When SQLite refuses the COMMIT, Laravel counts the transaction as over, and SQLite keeps it open.
                if (DB::transactionLevel() === 0 && DB::getPdo()->inTransaction()) {
                    DB::getPdo()->rollBack();
                }
                $busy = $exception instanceof HttpResponseException ? $exception->getResponse()->getStatusCode() === 503
                    : (new ConcurrencyErrorDetector)->causedByConcurrencyError($exception);
                if (! $busy || microtime(true) > $until) {
                    throw $exception;
                }
                usleep(50000);
            }
        }
    }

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
            if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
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
