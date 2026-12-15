<?php

namespace App\Services\returns;

use App\Models\DamagedInventoryUnit;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

class DamagedInventoryService
{
    /** @return array{items: array<int, array<string, mixed>>} */
    public function index(): array
    {
        $items = DamagedInventoryUnit::query()
            ->with(['classifiedBy:id,first_name,last_name', 'classifiedStore:id,name', 'currentStore:id,name', 'repairReceivedBy:id,first_name,last_name', 'repairReceivedStore:id,name', 'returnVisitItem:id,gross_unit_amount'])
            ->orderByRaw("CASE WHEN status = 'damaged' THEN 0 ELSE 1 END")
            ->orderBy('created_at')
            ->get();

        return ['items' => $items->map(fn (DamagedInventoryUnit $item): array => $this->mapItem($item))->all()];
    }

    /** @return array{items: array<int, array<string, mixed>>} */
    public function classifyInStoreDamage(Store $store, User $user, int $productId, int $quantity, string $reason, ?string $note): array
    {
        return DB::transaction(function () use ($store, $user, $productId, $quantity, $reason, $note): array {
            $product = Product::query()->find($productId);
            if (! $product) {
                throw new HttpException(404, 'Product not found.');
            }

            $balance = StoreStockBalance::query()
                ->where('product_id', $productId)
                ->where('store_id', $store->id)
                ->lockForUpdate()
                ->first();

            if (! $balance || $balance->availableQuantity() < $quantity) {
                throw new HttpException(409, 'The branch does not have enough unreserved stock to classify as damaged.');
            }

            $changed = StoreStockBalance::query()
                ->whereKey($balance->id)
                ->whereRaw('quantity - reserved_quantity >= ?', [$quantity])
                ->decrement('quantity', $quantity, ['updated_at' => now()]);

            if ($changed !== 1) {
                throw new HttpException(409, 'The branch stock changed before damage classification. Refresh and try again.');
            }

            $items = [];
            for ($ordinal = 0; $ordinal < $quantity; $ordinal++) {
                $items[] = DamagedInventoryUnit::query()->create([
                    'product_id' => $product->id,
                    'product_name' => (string) $product->name,
                    'product_image' => $product->image,
                    'classification_reason' => $reason,
                    'classified_by_user_id' => $user->id,
                    'classified_store_id' => $store->id,
                    'current_store_id' => $store->id,
                    'status' => 'damaged',
                    'repair_note' => $note,
                ]);
            }

            return ['items' => collect($items)->map(fn (DamagedInventoryUnit $item): array => $this->mapItem($item->load(['classifiedBy', 'classifiedStore', 'currentStore'])))->all()];
        });
    }

    /** @return array{item: array<string, mixed>} */
    public function receiveRepair(Store $store, User $user, int $damagedUnitId, ?string $note): array
    {
        return DB::transaction(function () use ($store, $user, $damagedUnitId, $note): array {
            $item = DamagedInventoryUnit::query()->whereKey($damagedUnitId)->lockForUpdate()->first();
            if (! $item) {
                throw new HttpException(404, 'Damaged inventory unit not found.');
            }

            if ($item->status === 'released') {
                return ['item' => $this->mapItem($item->load(['classifiedBy', 'classifiedStore', 'currentStore', 'repairReceivedBy', 'repairReceivedStore']))];
            }

            if ($item->status !== 'damaged') {
                throw new HttpException(409, 'This damaged unit cannot be released to stock.');
            }

            if (! $item->product_id) {
                throw new HttpException(409, 'The damaged unit has no product to release into stock.');
            }

            $balance = StoreStockBalance::query()->firstOrCreate(
                ['product_id' => $item->product_id, 'store_id' => $store->id],
                ['quantity' => 0, 'reserved_quantity' => 0],
            );
            $balance = StoreStockBalance::query()->whereKey($balance->id)->lockForUpdate()->first();
            if (! $balance) {
                throw new HttpException(409, 'The receiving branch inventory balance could not be locked.');
            }

            StoreStockBalance::query()->whereKey($balance->id)->increment('quantity', 1, ['updated_at' => now()]);
            $now = now();
            $item->forceFill([
                'current_store_id' => $store->id,
                'status' => 'released',
                'repair_received_by_user_id' => $user->id,
                'repair_received_store_id' => $store->id,
                'repair_received_at' => $now,
                'repair_note' => $note ?? $item->repair_note,
                'released_to_stock_at' => $now,
            ])->save();

            return ['item' => $this->mapItem($item->fresh(['classifiedBy', 'classifiedStore', 'currentStore', 'repairReceivedBy', 'repairReceivedStore', 'returnVisitItem:id,gross_unit_amount']))];
        });
    }

    /** @return array<string, mixed> */
    private function mapItem(DamagedInventoryUnit $item): array
    {
        return [
            'id' => (int) $item->id,
            'product_id' => $item->product_id === null ? null : (int) $item->product_id,
            'product_name' => $item->product_name,
            'product_image' => $item->product_image,
            'gross_unit_amount' => $item->customer_return_visit_item_id && $item->returnVisitItem
                ? (float) $item->returnVisitItem->gross_unit_amount
                : null,
            'classification_reason' => $item->classification_reason,
            'status' => $item->status,
            'classified_by' => $this->mapUser($item->classifiedBy),
            'classified_store' => $this->mapStore($item->classifiedStore),
            'current_store' => $this->mapStore($item->currentStore),
            'repair_received_by' => $this->mapUser($item->repairReceivedBy),
            'repair_received_store' => $this->mapStore($item->repairReceivedStore),
            'repair_received_at' => $item->repair_received_at?->toISOString(),
            'repair_note' => $item->repair_note,
            'released_to_stock_at' => $item->released_to_stock_at?->toISOString(),
            'created_at' => $item->created_at?->toISOString(),
        ];
    }

    /** @return array{id: int, name: string}|null */
    private function mapStore(?Store $store): ?array
    {
        return $store ? ['id' => (int) $store->id, 'name' => (string) $store->name] : null;
    }

    /** @return array{id: int, name: string}|null */
    private function mapUser(?User $user): ?array
    {
        return $user ? ['id' => (int) $user->id, 'name' => trim($user->first_name.' '.$user->last_name)] : null;
    }
}
