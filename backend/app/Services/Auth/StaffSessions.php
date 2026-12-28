<?php

namespace App\Services\Auth;

use App\Http\Resources\Accounts\StaffSessionResource;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** The devices a staff member is signed in on, for their own profile page (#404). A paired phone is not one of them. */
class StaffSessions
{
    /** @return list<array<string, mixed>> this device first, then the one used last */
    public function of(User $user, string $currentId): array
    {
        $rows = $this->mine($user)
            ->where('auth_version', $user->session_version)
            ->where('expires_at', '>', now())
            ->where(fn (Builder $deadline) => $deadline->whereNull('absolute_expires_at')->orWhere('absolute_expires_at', '>', now()))
            ->orderByRaw('CASE WHEN id = ? THEN 0 ELSE 1 END', [$currentId])
            ->orderByDesc('last_activity')
            ->get(['id', 'user_agent', 'last_activity']);

        // Not `->map()` on rows of the query builder: Scramble then loses the fields of every other list of the reference.
        $sessions = [];
        foreach ($rows as $session) {
            $sessions[] = StaffSessionResource::make($session, $currentId)->resolve();
        }

        return $sessions;
    }

    /** How many devices were signed out. Their live channels end with them (BroadcastChannelGrantService). */
    public function endOthers(User $user, string $currentId): int
    {
        $open = count($this->of($user, $currentId)) - 1;
        $this->mine($user)->where('id', '!=', $currentId)->delete();

        return max(0, $open);
    }

    private function mine(User $user): Builder
    {
        return DB::table('sessions')->where('scope', 'staff')->where('user_id', $user->id);
    }
}
