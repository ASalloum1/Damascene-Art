<?php

namespace App\Services\online;

use App\Models\OrderRefusal;
use App\Models\Store;
use App\Models\User;
use App\Support\ApiPresenter;

/**
 * A shipped online order refused at the door (#297, #301): the online manager records the reason,
 * an optional note and where the courier returns the parcel. The order payloads read the refusal
 * and the destinations through this service.
 */
class OrderRefusalService
{
    /** @var list<array{store_id: int, name: string, kind: string}>|null */
    private ?array $destinations = null;

    /**
     * Where a refused parcel can go back: the online store, then each active branch by name.
     * The warehouse is not a branch (spec: «المتجر الإلكتروني أو فرع»). Built once per request.
     *
     * @return list<array{store_id: int, name: string, kind: string}>
     */
    public function destinations(): array
    {
        return $this->destinations ??= Store::query()
            ->where(fn ($query) => $query->where('system_key', 'online-store')->orWhere('kind', 'physical'))
            ->orderByRaw("CASE WHEN system_key = 'online-store' THEN 0 ELSE 1 END")
            ->orderBy('name')
            ->orderBy('id')
            ->get(['id', 'name', 'kind', 'system_key', 'status'])
            ->filter(fn (Store $store): bool => $store->system_key === 'online-store'
                || ApiPresenter::normalizeStoreStatus($store->status) === 'active')
            ->map(fn (Store $store): array => ['store_id' => (int) $store->id, 'name' => $store->name, 'kind' => $store->kind])
            ->values()
            ->all();
    }

    /** @return array<string, mixed>|null */
    public function mapRefusal(?OrderRefusal $refusal): ?array
    {
        if (! $refusal) {
            return null;
        }

        return [
            'id' => $refusal->id,
            'reason' => $refusal->reason,
            'note' => $refusal->note,
            'destination' => [
                'store_id' => (int) $refusal->destination_store_id,
                'name' => $refusal->destinationStore?->name,
                'kind' => $refusal->destinationStore?->kind,
            ],
            'refused_at' => $refusal->refused_at,
            'refused_by' => self::person($refusal->refusedBy),
            'received_at' => $refusal->received_at,
            'received_by' => self::person($refusal->receivedBy),
        ];
    }

    /** @return array{id: int, name: string}|null */
    public static function person(?User $user): ?array
    {
        return $user ? ['id' => (int) $user->id, 'name' => ApiPresenter::fullName($user->first_name, $user->last_name)] : null;
    }
}
