<?php

namespace App\Services\backoffice;

use App\Http\Resources\Accounts\AccountDisableImpactResource;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

/** What disabling an account ends at once, and what stays waiting without the person (#404). It changes nothing. */
class AccountDisableImpact
{
    public function __construct(private readonly DashboardService $dashboards) {}

    /** @return array<string, mixed> */
    public function of(int $userId): array
    {
        $user = User::query()->with('storeManager.store')->find($userId);
        if (! $user) {
            throw new HttpException(404, 'User not found.');
        }

        return AccountDisableImpactResource::make([
            'open_sessions' => $this->notExpired('sessions', $user)
                ->where(fn ($query) => $query->whereNull('absolute_expires_at')->orWhere('absolute_expires_at', '>', now()))
                ->count(),
            'paired_phones' => $this->notExpired('pos_phone_devices', $user)->count(),
            'waiting' => $this->waiting($user),
        ])->resolve();
    }

    private function notExpired(string $table, User $user): Builder
    {
        return DB::table($table)->where('user_id', $user->id)->where('expires_at', '>', now());
    }

    /**
     * The numbers of the person's own home page. Nobody else can open the pages behind them.
     *
     * @return array<string, int>|null
     */
    private function waiting(User $user): ?array
    {
        $store = $user->storeManager?->store;
        if (! $store || ApiPresenter::normalizeStoreStatus($store->status) !== 'active') {
            return null;
        }
        $home = match ($user->type) {
            'store-manager' => $this->dashboards->forBranch($store, $user),
            'online-manager' => $this->dashboards->forOnline($user),
            default => null,
        };

        return $home['workbench']['counts'] ?? null;
    }
}
