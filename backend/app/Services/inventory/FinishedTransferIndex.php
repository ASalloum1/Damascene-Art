<?php

namespace App\Services\inventory;

use App\Models\Product;
use App\Models\StockTransfer;
use App\Services\search\SearchText;
use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Builder;

/**
 * Which finished transfers stand on a page (#404), the latest first. The search reads a few columns of every one of them;
 * what a row shows is loaded for the rows of the page only.
 */
class FinishedTransferIndex
{
    private const PER_PAGE = 25;

    /**
     * @param  Builder<StockTransfer>  $visible  every finished transfer that the reader may see
     * @param  array{per_page?: int|string, cursor?: int|string, q?: string|null, transfer?: int|string}  $filters
     * @return array{ids: list<int>, page: array{per_page: int, remaining: int, next_cursor: int|null}}
     */
    public function page(Builder $visible, array $filters): array
    {
        $words = SearchText::fold((string) ($filters['q'] ?? ''));
        $found = $visible
            ->when($filters['transfer'] ?? null, fn (Builder $query, int|string $id) => $query->whereKey($id))
            ->with(['fromStore:id,name', 'toStore:id,name', 'restockAllocation.requestLine.restockRequest', 'orderPiece.productCart.cart'])
            ->latest('completed_at')->latest('id')
            ->get(['id', 'product_id', 'product_name', 'from_store_id', 'to_store_id', 'order_item_allocation_id'])
            ->filter(fn (StockTransfer $transfer): bool => $this->holds($transfer, $words))
            ->modelKeys();

        $perPage = (int) ($filters['per_page'] ?? self::PER_PAGE);
        // The page goes on after the last row, so what finishes in between neither hides a row nor brings one twice.
        $last = isset($filters['cursor']) ? array_search((int) $filters['cursor'], $found, true) : null;
        $from = $last === null ? 0 : ($last === false ? count($found) : $last + 1);
        $ids = array_slice($found, $from, $perPage);
        $remaining = count($found) - $from - count($ids);

        return [
            'ids' => $ids,
            'page' => [
                'per_page' => $perPage,
                'remaining' => $remaining,
                'next_cursor' => $remaining > 0 ? end($ids) : null,
            ],
        ];
    }

    /** @param list<string> $words */
    private function holds(StockTransfer $transfer, array $words): bool
    {
        if ($words === []) {
            return true;
        }

        $saved = implode(' ', SearchText::fold(implode(' ', array_filter([
            $transfer->product_name,
            $transfer->product_id === null ? null : Product::qrCodeForId($transfer->product_id),
            $transfer->reference(),
            $transfer->restockAllocation?->requestLine?->restockRequest?->request_number,
            $transfer->orderPiece ? ApiPresenter::orderNumber($transfer->orderPiece->productCart->cart) : null,
            $transfer->fromStore->name,
            $transfer->toStore->name,
        ]))));

        return array_all($words, fn (string $word): bool => str_contains($saved, $word));
    }
}
