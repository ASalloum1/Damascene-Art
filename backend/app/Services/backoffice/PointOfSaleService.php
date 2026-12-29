<?php

namespace App\Services\backoffice;

use App\Http\Resources\Sales\InStoreSaleResource;
use App\Models\InStoreSale;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\search\SearchText;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

class PointOfSaleService
{
    public function savedSale(Store $store, string $confirmationKey): ?array
    {
        $sale = $this->findSale($store, $confirmationKey);

        return $sale ? InStoreSaleResource::make($sale)->resolve() : null;
    }

    /** The most products of one answer. */
    private const PAGE = 50;

    /**
     * What the branch can sell, or what is found for a typed name or a code, a page at a time.
     *
     * @scramble-return array{products: list<array{id:int,name:string,category:?string,category_english_name:?string,qr_enabled:bool,qr_code:?string,image:?string,price:float,available_quantity:int}>, total: int}
     */
    public function searchProducts(Store $store, ?string $search, int $page = 1): array
    {
        $qrProductId = $search === null ? null : Product::idFromQrCode($search);
        $branchProducts = Product::query()
            ->whereHas('stockBalances', fn ($query) => $query->where('store_id', $store->id))
            ->where(function ($query): void {
                $query->whereNull('status')->orWhereNotIn('status', ['hidden', 'مخفي']);
            });
        $matching = $branchProducts->clone()
            ->when($search !== null, function ($query) use ($search, $qrProductId, $branchProducts): void {
                if ($qrProductId !== null) {
                    $query->whereKey($qrProductId)->where('qr_enabled', true);
                } else {
                    $query->whereKey($this->named($branchProducts, $search));
                }
            })
            ->when($search === null, fn ($query) => $query->whereHas('stockBalances', fn ($balance) => $balance
                ->where('store_id', $store->id)
                ->whereColumn('quantity', '>', 'reserved_quantity')));

        $products = $matching->clone()
            ->with(['category', 'stockBalances' => fn ($query) => $query->where('store_id', $store->id)])
            ->orderBy('name')
            ->orderBy('id')
            ->forPage($page, self::PAGE)
            ->get()
            ->map(fn (Product $product): array => [
                'id' => $product->id,
                'name' => $product->name,
                'category' => $product->category?->name,
                'category_english_name' => $product->category?->english_name,
                'qr_enabled' => (bool) $product->qr_enabled,
                'qr_code' => $product->qr_code,
                'image' => $product->image,
                'price' => (float) ($product->new_price ?? $product->old_price ?? 0),
                'available_quantity' => $product->stockBalances->first()?->availableQuantity() ?? 0,
            ])
            ->all();

        return ['products' => $products, 'total' => $matching->count()];
    }

    /**
     * The products with the typed text in their name, however people spell its letters: «صينيه» finds «صينيّة».
     *
     * @param  Builder<Product>  $products
     * @return list<int>
     */
    private function named(Builder $products, string $typed): array
    {
        $words = implode(' ', SearchText::fold($typed));

        return $products->clone()->get(['id', 'name'])
            ->filter(fn (Product $product): bool => mb_stripos($product->name, $typed) !== false
                || ($words !== '' && str_contains(implode(' ', SearchText::fold($product->name)), $words)))
            ->modelKeys();
    }

    /**
     * Create a confirmed sale and its cash movement together. Confirmation keys
     * are unique per store; identical retries return the saved sale.
     *
     * @param  array{confirmation_key:string,items:array<int,array{product_id:int,quantity:int,unit_price?:numeric|null}>,final_total?:numeric|null,coupon_code?:string|null,coupon_terms?:array|null}  $data
     * @return array<string, mixed>
     */
    public function confirmSale(Store $store, User $actor, array $data): array
    {
        $lines = collect($data['items']);
        $code = isset($data['coupon_code']) ? strtoupper(trim($data['coupon_code'])) : null;
        $fingerprint = $this->fingerprint($lines, $data['final_total'] ?? null, $code);
        $confirmationKey = $data['confirmation_key'];

        if ($existing = $this->findSale($store, $confirmationKey)) {
            return $this->returnRetry($existing, $fingerprint);
        }

        try {
            return DB::transaction(function () use ($store, $actor, $data, $lines, $confirmationKey, $fingerprint, $code): array {
                $locked = Store::query()->whereKey($store->id)->lockForUpdate()->first();
                if (! $locked) {
                    throw new HttpException(404, 'Store not found.');
                }
                BranchTrading::ensureActive($locked);

                if ($existing = $this->findSale($store, $confirmationKey)) {
                    return $this->returnRetry($existing, $fingerprint);
                }

                $productIds = $lines->pluck('product_id')->map(fn ($id): int => (int) $id)->all();
                $products = Product::query()
                    ->with('category')
                    ->whereIn('id', $productIds)
                    ->whereHas('stockBalances', fn ($query) => $query->where('store_id', $store->id))
                    ->where(function ($query): void {
                        $query->whereNull('status')->orWhereNotIn('status', ['hidden', 'مخفي']);
                    })
                    ->orderBy('id')
                    ->get()
                    ->keyBy('id');

                if ($products->count() !== count($productIds)) {
                    throw new HttpException(404, 'لا يمكن بيع منتج غير متاح في هذا الفرع.');
                }

                $balances = StoreStockBalance::query()
                    ->where('store_id', $store->id)
                    ->whereIn('product_id', $productIds)
                    ->orderBy('product_id')
                    ->orderBy('store_id')
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('product_id');

                // Recheck after locking stock so an identical retry observes the
                // first request's committed sale instead of checking depleted stock.
                if ($existing = $this->findSale($store, $confirmationKey)) {
                    return $this->returnRetry($existing, $fingerprint);
                }

                $orderedLines = $lines->sortBy('product_id')->values();
                foreach ($orderedLines as $line) {
                    $productId = (int) $line['product_id'];
                    $quantity = (int) $line['quantity'];
                    $available = $balances->get($productId)?->availableQuantity() ?? 0;

                    if ($available < $quantity) {
                        throw new HttpException(409, 'لا تكفي الكمية المتاحة لإتمام البيع. راجع الرصيد ثم حاول مرة أخرى.');
                    }
                }

                foreach ($orderedLines as $line) {
                    $updated = StoreStockBalance::query()
                        ->where('store_id', $store->id)
                        ->where('product_id', (int) $line['product_id'])
                        ->whereRaw('quantity - reserved_quantity >= ?', [(int) $line['quantity']])
                        ->decrement('quantity', (int) $line['quantity'], ['updated_at' => now()]);

                    if ($updated !== 1) {
                        throw new HttpException(409, 'لا تكفي الكمية المتاحة لإتمام البيع. راجع الرصيد ثم حاول مرة أخرى.');
                    }
                }

                $preparedLines = $lines->map(function (array $line) use ($products): array {
                    /** @var Product $product */
                    $product = $products->get((int) $line['product_id']);
                    $catalogPrice = $this->money($product->new_price ?? $product->old_price ?? 0);
                    $unitPrice = ! array_key_exists('unit_price', $line) || $line['unit_price'] === null
                        ? $catalogPrice
                        : $this->money($line['unit_price']);

                    return [
                        'product' => $product,
                        'product_id' => $product->id,
                        'product_name' => $product->name,
                        'quantity' => (int) $line['quantity'],
                        'catalog_unit_price' => $catalogPrice,
                        'unit_price' => $unitPrice,
                        'line_total' => $this->money((float) $unitPrice * (int) $line['quantity']),
                    ];
                });

                $subtotal = $this->money($preparedLines->sum(fn (array $line): float => (float) $line['line_total']));
                $total = isset($data['final_total']) && $data['final_total'] !== null
                    ? $this->money($data['final_total'])
                    : $subtotal;
                $redemption = null;
                if ($code !== null) {
                    abort_if(isset($data['final_total']) || $lines->contains(fn ($line) => isset($line['unit_price'])), 422);
                    $redemption = app(PosCouponService::class)->redeem($code, $data['coupon_terms'] ?? null, (float) $subtotal);
                    $total = $this->money($redemption['total']);
                }
                $confirmedAt = now();

                $sale = InStoreSale::query()->create([
                    'store_id' => $store->id,
                    'confirmed_by_user_id' => $actor->id,
                    'confirmation_key' => $confirmationKey,
                    'request_fingerprint' => $fingerprint,
                    'coupon_id' => $redemption['id'] ?? null,
                    'coupon_code' => $code,
                    'coupon_discount' => $redemption['discount'] ?? 0,
                    'subtotal' => $subtotal,
                    'total' => $total,
                    'confirmed_at' => $confirmedAt,
                ]);

                foreach ($preparedLines as $line) {
                    $sale->items()->create([
                        'product_id' => $line['product_id'],
                        'product_name' => $line['product_name'],
                        'quantity' => $line['quantity'],
                        'catalog_unit_price' => $line['catalog_unit_price'],
                        'unit_price' => $line['unit_price'],
                        'line_total' => $line['line_total'],
                    ]);
                }

                TreasuryMovement::query()->create([
                    'store_id' => $store->id,
                    'movement_type' => 'pos_sale',
                    'source_type' => 'in_store_sale',
                    'source_id' => $sale->id,
                    'signed_amount' => $total,
                    'recorded_by_user_id' => $actor->id,
                    'posted_at' => $confirmedAt,
                ]);

                return InStoreSaleResource::make($sale->load(['store', 'items', 'confirmedBy']))->resolve();
            }, attempts: 3);
        } catch (QueryException $exception) {
            // A concurrent request may win the unique confirmation key. Only
            // convert that database race to an idempotent response if its sale exists.
            $existing = $this->findSale($store, $confirmationKey);
            if ($existing) {
                return $this->returnRetry($existing, $fingerprint);
            }

            throw $exception;
        }
    }

    private function fingerprint(Collection $lines, mixed $finalTotal, ?string $code): string
    {
        $normalizedLines = $lines
            ->map(fn (array $line): array => [
                'product_id' => (int) $line['product_id'],
                'quantity' => (int) $line['quantity'],
                'unit_price' => array_key_exists('unit_price', $line) && $line['unit_price'] !== null
                    ? $this->money($line['unit_price'])
                    : null,
            ])
            ->sortBy('product_id')
            ->values()
            ->all();

        return hash('sha256', json_encode([
            'items' => $normalizedLines,
            ...($code === null ? [] : ['coupon_code' => $code]),
            'final_total' => $finalTotal === null ? null : $this->money($finalTotal),
        ], JSON_THROW_ON_ERROR));
    }

    private function findSale(Store $store, string $confirmationKey): ?InStoreSale
    {
        return InStoreSale::query()
            ->with(['store', 'items', 'confirmedBy'])
            ->where('store_id', $store->id)
            ->where('confirmation_key', $confirmationKey)
            ->first();
    }

    /**
     * @return array<string, mixed>
     */
    private function returnRetry(InStoreSale $sale, string $fingerprint): array
    {
        if (! hash_equals($sale->request_fingerprint, $fingerprint)) {
            throw new HttpException(409, 'مفتاح التأكيد مستخدم لفاتورة أخرى.');
        }

        return InStoreSaleResource::make($sale)->resolve();
    }

    private function money(mixed $amount): string
    {
        return number_format(round((float) $amount, 2), 2, '.', '');
    }
}
