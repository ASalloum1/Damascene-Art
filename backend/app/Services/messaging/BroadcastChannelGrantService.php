<?php

namespace App\Services\messaging;

use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\CustomerReturnUnitAcceptance;
use App\Models\OrderItemAllocation;
use App\Models\User;
use App\Services\Auth\PortalActorAccess;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

class BroadcastChannelGrantService
{
    private const STAFF_TYPES = ['admin', 'store-manager', 'online-manager'];

    public function deriveChannelKey(string $scope, int $userId, string $sessionId, int $authVersion): string
    {
        return hash_hmac(
            'sha256',
            "damascene-realtime-grant:v1|{$scope}|{$userId}|{$sessionId}|{$authVersion}",
            (string) config('app.key'),
        );
    }

    public function keyForRequest(Request $request, User $user, string $scope): ?string
    {
        if (! in_array($scope, ['customer', 'staff'], true) || ! $request->hasSession()) {
            return null;
        }

        $sessionId = (string) $request->session()->getId();
        if ($sessionId === '') {
            return null;
        }

        return $this->deriveChannelKey($scope, (int) $user->id, $sessionId, (int) $user->session_version);
    }

    public function matchesCurrentRequest(Request $request, User $user, string $expectedScope, string $requestedKey): bool
    {
        if ($requestedKey === '' || $request->attributes->get('portal.scope') !== $expectedScope) {
            return false;
        }

        if (! PortalActorAccess::isActive($user)) {
            return false;
        }

        $actualKey = $this->keyForRequest($request, $user, $expectedScope);

        return $actualKey !== null && hash_equals($actualKey, $requestedKey);
    }

    /**
     * @param  array<int, int>  $userIds
     * @return array<int, string>
     */
    public function activeKeysForUsers(array $userIds, string $scope): array
    {
        $normalizedIds = array_values(array_unique(array_filter(
            array_map('intval', $userIds),
            static fn (int $id): bool => $id > 0,
        )));

        if ($normalizedIds === [] || ! in_array($scope, ['customer', 'staff'], true)) {
            return [];
        }

        try {
            $now = now();
            $rows = DB::connection(config('session.connection'))
                ->table(config('session.table'))
                ->join('users', 'users.id', '=', 'sessions.user_id')
                ->where('sessions.scope', $scope)
                ->whereIn('sessions.user_id', $normalizedIds)
                ->whereColumn('sessions.auth_version', 'users.session_version')
                ->whereRaw('LOWER(TRIM(users.status)) IN (?, ?, ?, ?)', PortalActorAccess::ACTIVE_STATUSES)
                ->whereNotNull('sessions.expires_at')
                ->where('sessions.expires_at', '>', $now)
                ->where(static function ($deadline) use ($now): void {
                    $deadline->whereNull('sessions.absolute_expires_at')
                        ->orWhere('sessions.absolute_expires_at', '>', $now);
                })
                ->select([
                    'sessions.id as session_id',
                    'sessions.user_id as user_id',
                    'sessions.auth_version as auth_version',
                ])
                ->get();
        } catch (Throwable) {
            // Fail closed: never fall back to static channels if grant lookup fails.
            return [];
        }

        $keys = [];
        foreach ($rows as $row) {
            $keys[] = $this->deriveChannelKey(
                $scope,
                (int) $row->user_id,
                (string) $row->session_id,
                (int) $row->auth_version,
            );
        }

        return array_values(array_unique($keys));
    }

    /**
     * @return array<int, PrivateChannel>
     */
    public function internalConversationChannels(int $conversationId): array
    {
        $participants = ConversationParticipant::query()
            ->where('conversation_id', $conversationId)
            ->with(['user.admin', 'user.storeManager.store'])
            ->get();

        $authorizedStaffIds = [];
        foreach ($participants as $participant) {
            $user = $participant->user;
            if ($user && $this->isAuthorizedActiveStaff($user)) {
                $authorizedStaffIds[] = (int) $user->id;
            }
        }

        return array_map(
            static fn (string $key): PrivateChannel => new PrivateChannel("internal-conversations.{$conversationId}.{$key}"),
            $this->activeKeysForUsers($authorizedStaffIds, 'staff'),
        );
    }

    /**
     * @return array<int, PrivateChannel>
     */
    public function supportConversationChannels(int $conversationId): array
    {
        $conversation = Conversation::query()
            ->where('id', $conversationId)
            ->where('kind', SupportConversationService::KIND)
            ->first();

        if (! $conversation) {
            return [];
        }

        $channels = [];

        if ($conversation->customer_user_id) {
            $customer = User::query()->with('customer')->find($conversation->customer_user_id);
            if ($customer && $this->isAuthorizedActiveCustomer($customer)) {
                foreach ($this->activeKeysForUsers([(int) $customer->id], 'customer') as $key) {
                    $channels[] = new PrivateChannel("support-conversations.{$conversationId}.{$key}");
                }
            }
        }

        $staffIds = $this->activeSupportStaffIds(SupportConversationService::isAdminOnly($conversation->linked_type));
        foreach ($this->activeKeysForUsers($staffIds, 'staff') as $key) {
            $channels[] = new PrivateChannel("support-conversations.{$conversationId}.{$key}");
        }

        return $channels;
    }

    /**
     * The staff inbox channels that hear about this conversation: an admin-only
     * conversation (#262) reaches the admins' sessions alone.
     *
     * @return array<int, PrivateChannel>
     */
    public function supportInboxChannels(int $conversationId): array
    {
        $linkedType = Conversation::query()
            ->where('id', $conversationId)
            ->where('kind', SupportConversationService::KIND)
            ->value('linked_type');
        $staffIds = $this->activeSupportStaffIds(SupportConversationService::isAdminOnly($linkedType));

        return array_map(
            static fn (string $key): PrivateChannel => new PrivateChannel("support-inbox.{$key}"),
            $this->activeKeysForUsers($staffIds, 'staff'),
        );
    }

    /**
     * @return array<int, PrivateChannel>
     */
    public function customerSupportInboxChannels(int $customerUserId): array
    {
        $customer = User::query()->with('customer')->find($customerUserId);
        if (! $customer || ! $this->isAuthorizedActiveCustomer($customer)) {
            return [];
        }

        return array_map(
            static fn (string $key): PrivateChannel => new PrivateChannel("customer-support-inbox.{$key}"),
            $this->activeKeysForUsers([(int) $customer->id], 'customer'),
        );
    }

    /**
     * One channel per live staff session that may open the fulfillment task: every Admin, the
     * online-store manager, and the manager of the branch the task is assigned to (#243).
     *
     * @return array<int, PrivateChannel>
     */
    public function fulfillmentMessageChannels(int $allocationId): array
    {
        $storeId = OrderItemAllocation::query()->whereKey($allocationId)->value('store_id');
        if ($storeId === null) {
            return [];
        }

        return array_map(
            static fn (string $key): PrivateChannel => new PrivateChannel("fulfillment-messages.{$key}"),
            $this->activeKeysForUsers($this->fulfillmentStaffIds([(int) $storeId]), 'staff'),
        );
    }

    /**
     * One channel per live staff session that follows a task on the order: every Admin, the
     * online-store manager, and the managers of the branches with a task on it (16.19).
     *
     * @return array<int, PrivateChannel>
     */
    public function fulfillmentStatusChannels(int $orderId): array
    {
        $storeIds = OrderItemAllocation::query()
            ->whereHas('productCart', static fn ($line) => $line->where('cart_id', $orderId))
            ->distinct()
            ->pluck('store_id')
            ->map(static fn ($id): int => (int) $id)
            ->all();
        // Legacy orders have no tasks. Only the Admin sees their accepted returns (#297).
        if ($storeIds === [] && ! CustomerReturnUnitAcceptance::query()
            ->whereHas('productCart', static fn ($line) => $line->where('cart_id', $orderId))->exists()) {
            return [];
        }

        return array_map(
            static fn (string $key): PrivateChannel => new PrivateChannel("fulfillment-status.{$key}"),
            $this->activeKeysForUsers($this->fulfillmentStaffIds($storeIds), 'staff'),
        );
    }

    /**
     * @param  array<int, int>  $storeIds
     * @return array<int, int>
     */
    private function fulfillmentStaffIds(array $storeIds): array
    {
        $users = User::query()
            ->whereRaw('LOWER(TRIM(status)) IN (?, ?, ?, ?)', PortalActorAccess::ACTIVE_STATUSES)
            ->where(static function ($recipients) use ($storeIds): void {
                $recipients->whereIn('type', $storeIds === [] ? ['admin'] : ['admin', 'online-manager'])
                    ->orWhere(static fn ($branch) => $branch
                        ->where('type', 'store-manager')
                        ->whereHas('storeManager.store', static fn ($store) => $store->whereKey($storeIds)));
            })
            ->with(['admin', 'storeManager.store'])
            ->get();

        $ids = [];
        foreach ($users as $user) {
            // A branch manager follows only the tasks of its own branch; Admins and the online manager follow all.
            $branchId = $user->type === 'store-manager' ? (int) ($user->storeManager?->store?->id ?? 0) : null;
            if ($branchId !== null && ! in_array($branchId, $storeIds, true)) {
                continue;
            }
            if ($this->canReceiveFulfillmentMessages($user, $branchId)) {
                $ids[] = (int) $user->id;
            }
        }

        return $ids;
    }

    /**
     * Whether a staff member may follow fulfillment tasks (their messages and status) at all, or,
     * given a store, a task assigned to that store. Mirrors FulfillmentMessageService's access rules.
     */
    public function canReceiveFulfillmentMessages(User $user, ?int $storeId = null): bool
    {
        if (! $this->isAuthorizedActiveStaff($user)) {
            return false;
        }

        if ($user->type !== 'store-manager') {
            return true;
        }

        $branchId = $user->storeManager?->store?->id;

        return $branchId !== null && ($storeId === null || (int) $branchId === $storeId);
    }

    /**
     * Returns raw channel names (without "private-" prefix) for Laravel's
     * BroadcastNotificationCreated, which wraps each entry in PrivateChannel.
     *
     * @return array<int, string>
     */
    public function notificationChannelsForUser(User $user): array
    {
        $fresh = User::query()->with(['admin', 'customer', 'storeManager.store'])->find($user->id);
        if (! $fresh) {
            return [];
        }

        if ($fresh->type === 'customers') {
            if (! $this->isAuthorizedActiveCustomer($fresh)) {
                return [];
            }
            $scope = 'customer';
        } elseif (in_array($fresh->type, self::STAFF_TYPES, true)) {
            if (! $this->isAuthorizedActiveStaff($fresh)) {
                return [];
            }
            $scope = 'staff';
        } else {
            return [];
        }

        return array_map(
            static fn (string $key): string => "App.Models.User.{$fresh->id}.{$key}",
            $this->activeKeysForUsers([(int) $fresh->id], $scope),
        );
    }

    /**
     * @return array<int, int>
     */
    private function activeSupportStaffIds(bool $adminsOnly = false): array
    {
        $users = User::query()
            ->whereIn('type', $adminsOnly ? ['admin'] : ['admin', 'online-manager'])
            ->whereRaw('LOWER(TRIM(status)) IN (?, ?, ?, ?)', PortalActorAccess::ACTIVE_STATUSES)
            ->with(['admin', 'storeManager.store'])
            ->get();

        $ids = [];
        foreach ($users as $user) {
            if ($this->isAuthorizedActiveStaff($user)) {
                $ids[] = (int) $user->id;
            }
        }

        return $ids;
    }

    private function isAuthorizedActiveCustomer(User $user): bool
    {
        return $user->type === 'customers'
            && PortalActorAccess::isActive($user)
            && $user->customer !== null;
    }

    private function isAuthorizedActiveStaff(User $user): bool
    {
        if (! PortalActorAccess::isActive($user) || ! in_array($user->type, self::STAFF_TYPES, true)) {
            return false;
        }

        if ($user->type === 'admin') {
            return $user->admin !== null;
        }

        if ($user->type === 'online-manager') {
            return $user->storeManager !== null
                && $user->storeManager->store?->system_key === 'online-store';
        }

        return $user->storeManager !== null;
    }
}
