<?php

namespace App\Services\online;

use App\Models\Cart;
use App\Models\DamagedInventoryUnit;
use App\Models\OrderRefusal;
use App\Models\OrderRefusalUnit;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\ExpensesVendorsService;
use App\Services\messaging\FulfillmentStatusAnnouncer;
use App\Support\ApiPresenter;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * A refused parcel back at the location the online manager chose (#302). Only that location
 * receives it, inspecting every purchased unit (order line + 1-based ordinal, ADR 0011) once:
 * an intact unit goes back on sale there, a damaged one enters damaged inventory in the
 * receiver's custody, and a missing one moves no stock.
 */
class RefusedParcelService
{
    public const DAMAGE_REASON = 'refused_delivery';

    private const RELATIONS = [
        'cart.productCarts', 'cart.shipping:id,cart_id,agreed_shipping_price',
        'units', 'destinationStore', 'refusedBy', 'receivedBy', 'courierExpense:id,cart_id,store_id,amount',
    ];

    public function __construct(
        private readonly ExpensesVendorsService $expenses,
        private readonly OrderRefusalService $refusals,
        private readonly FulfillmentStatusAnnouncer $statusAnnouncer,
    ) {}

    /**
     * Pending parcels first, then received ones, newest first in each group. Without a location
     * (the online manager) every parcel is listed, but only the online store's can be received.
     *
     * @return list<array<string, mixed>>
     */
    public function parcels(Store $viewer, bool $onlyOwn): array
    {
        return OrderRefusal::query()
            ->with(self::RELATIONS)
            ->when($onlyOwn, fn ($query) => $query->where('destination_store_id', $viewer->id))
            ->orderByRaw('CASE WHEN received_at IS NULL THEN 0 ELSE 1 END')
            ->latest('refused_at')
            ->latest('id')
            ->get()
            ->map(fn (OrderRefusal $refusal): array => $this->mapParcel($refusal, $viewer))
            ->all();
    }

    /**
     * @param  list<array{product_cart_id: int|string, unit_ordinal: int|string, condition: string, note?: string|null}>  $units
     * @return array<string, mixed>
     */
    public function receive(Store $location, User $actor, int $refusalId, array $units, string $courierPaid): array
    {
        $candidate = OrderRefusal::query()->whereKey($refusalId)->first();
        if (! $candidate || (int) $candidate->destination_store_id !== (int) $location->id) {
            throw new HttpException(404, 'The refused parcel was not found.');
        }

        $applied = false;
        // ADR 0011 lock order: the receiving store row, then the order, then the refusal.
        DB::transaction(function () use ($location, $actor, $refusalId, $candidate, $units, $courierPaid, &$applied): void {
            if (! Store::query()->whereKey($location->id)->lockForUpdate()->first()) {
                throw new HttpException(404, 'The receiving location was not found.');
            }
            $order = Cart::query()->with('productCarts')->whereKey($candidate->cart_id)->lockForUpdate()->first();
            $refusal = OrderRefusal::query()
                ->whereKey($refusalId)
                ->where('destination_store_id', $location->id)
                ->lockForUpdate()
                ->first();
            if (! $order || ! $refusal) {
                throw new HttpException(404, 'The refused parcel was not found.');
            }
            if ($refusal->received_at) {
                return;
            }
            if (ApiPresenter::normalizeOrderStatus($order->status) !== 'refused') {
                throw new HttpException(409, 'يُستلم الطرد لطلب مرفوض عند الاستلام فقط.');
            }

            $inspected = $this->inspectedUnits($order, $units);
            $this->restockIntactUnits($inspected->where('condition', 'intact'), (int) $location->id);

            foreach ($inspected as $unit) {
                $row = OrderRefusalUnit::query()->create([
                    'order_refusal_id' => $refusal->id,
                    'product_cart_id' => $unit['line']->id,
                    'unit_ordinal' => $unit['ordinal'],
                    'condition' => $unit['condition'],
                    'note' => $unit['note'],
                ]);
                if ($unit['condition'] === 'damaged') {
                    $snapshot = $unit['line']->product_snapshot ?? [];
                    DamagedInventoryUnit::query()->create([
                        'product_id' => $unit['line']->product_id,
                        'product_cart_id' => $unit['line']->id,
                        'product_name' => (string) ($snapshot['name'] ?? $unit['line']->product?->name ?? 'Refused damaged item'),
                        'product_image' => $snapshot['image'] ?? null,
                        'unit_amount' => self::grossUnitAmount($unit['line']),
                        'classification_reason' => self::DAMAGE_REASON,
                        'classified_by_user_id' => $actor->id,
                        'classified_store_id' => $location->id,
                        'current_store_id' => $location->id,
                        'status' => 'damaged',
                        'order_refusal_unit_id' => $row->id,
                    ]);
                }
            }

            $refusal->forceFill([
                'received_by_user_id' => $actor->id, 'received_at' => now(), 'courier_payment_recorded' => true,
            ])->save();
            if ($courierPaid > 0) {
                $this->expenses->recordCourierExpense($location, $order, $actor, $courierPaid, $refusal->received_at);
            }
            $applied = true;
        }, attempts: 3);

        if ($applied) {
            $this->statusAnnouncer->announce((int) $candidate->cart_id, 'RefusedParcelService.receive');
        }

        return $this->mapParcel(OrderRefusal::query()->with(self::RELATIONS)->findOrFail($refusalId), $location);
    }

    /**
     * Each purchased unit of the order, listed once, with what the receiver found (null before receipt).
     *
     * @scramble-return list<array{product_cart_id: int, unit_ordinal: int, product_id: int|null, product_name: string, product_image: string|null, unit_price: string, condition: string|null, note: string|null}>
     */
    public static function units(OrderRefusal $refusal): array
    {
        $found = $refusal->units->keyBy(fn (OrderRefusalUnit $unit): string => $unit->product_cart_id.':'.$unit->unit_ordinal);

        return $refusal->cart->productCarts
            ->sortBy('id')
            ->flatMap(function (ProductCart $line) use ($found): array {
                $snapshot = $line->product_snapshot ?? [];

                $unitPrice = self::grossUnitAmount($line);

                return array_map(function (int $ordinal) use ($line, $snapshot, $found, $unitPrice): array {
                    $unit = $found->get($line->id.':'.$ordinal);

                    return [
                        'product_cart_id' => (int) $line->id,
                        'unit_ordinal' => $ordinal,
                        'product_id' => $line->product_id ? (int) $line->product_id : null,
                        'product_name' => $snapshot['name'] ?? 'منتج غير متاح',
                        'product_image' => $snapshot['image'] ?? null,
                        'unit_price' => $unitPrice,
                        'condition' => $unit?->condition,
                        'note' => $unit?->note,
                    ];
                }, (int) $line->count > 0 ? range(1, (int) $line->count) : []);
            })
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>
     *
     * @scramble-return array{
     *     agreed_shipping_price: string|null, courier_paid_max: string, courier_paid: string|null, order_id: int, order_number: string,
     *     id: int, reason: string, note: string|null, destination: array{store_id: int, name: string|null, kind: string|null},
     *     refused_at: string, refused_by: array{id: int, name: string}|null, received_at: string|null, received_by: array{id: int, name: string}|null,
     *     units: list<array{product_cart_id: int, unit_ordinal: int, product_id: int|null, product_name: string, product_image: string|null, unit_price: string, condition: string|null, note: string|null}>,
     *     can_receive: bool,
     * }
     */
    private function mapParcel(OrderRefusal $refusal, Store $viewer): array
    {
        $agreed = $refusal->cart->shipping?->agreed_shipping_price;
        $own = (int) $refusal->destination_store_id === (int) $viewer->id;

        return [
            'agreed_shipping_price' => $agreed === null ? null : number_format((float) $agreed, 2, '.', ''),
            'courier_paid_max' => OrderRefusal::COURIER_PAID_MAX,
            'courier_paid' => $own ? $refusal->courierPaid() : null,
            'order_id' => (int) $refusal->cart_id,
            'order_number' => ApiPresenter::orderNumber($refusal->cart),
        ] + $this->refusals->mapRefusal($refusal) + [
            'can_receive' => ! $refusal->received_at && $own,
        ];
    }

    /**
     * Every purchased unit exactly once, as createDraft checks a return (ADR 0011).
     *
     * @param  list<array<string, mixed>>  $units
     * @return Collection<int, array{line: ProductCart, ordinal: int, condition: string, note: ?string}>
     */
    private function inspectedUnits(Cart $order, array $units): Collection
    {
        $lines = $order->productCarts->keyBy('id');
        $expected = (int) $order->productCarts->sum('count');
        $seen = [];
        $inspected = collect();
        foreach (array_values($units) as $index => $unit) {
            $line = $lines->get((int) $unit['product_cart_id']);
            $ordinal = (int) $unit['unit_ordinal'];
            $key = ((int) $unit['product_cart_id']).':'.$ordinal;
            if (! $line || $ordinal < 1 || $ordinal > (int) $line->count || isset($seen[$key])) {
                throw ValidationException::withMessages(['units' => 'Inspect every piece of this parcel exactly once.']);
            }
            $seen[$key] = true;
            $note = trim((string) ($unit['note'] ?? ''));
            if ($unit['condition'] === 'missing' && $note === '') {
                throw ValidationException::withMessages(["units.$index.note" => 'Add a note about the missing piece.']);
            }
            if ($unit['condition'] !== 'missing' && ! $line->product_id) {
                throw new HttpException(409, 'تعذّر استلام القطعة لأن بطاقة المنتج لم تعد متاحة.');
            }
            $inspected->push(['line' => $line, 'ordinal' => $ordinal, 'condition' => $unit['condition'], 'note' => $note === '' ? null : $note]);
        }
        if (count($seen) !== $expected) {
            throw ValidationException::withMessages(['units' => 'Inspect every piece of this parcel exactly once.']);
        }

        return $inspected;
    }

    /**
     * +1 per intact unit at the location that received it (#302). A legacy product (ADR 0043) with
     * no balance row anywhere keeps products.amount when the online store receives it, as
     * restoreLegacyUnits does on cancellation. A branch that receives one needs a row, which makes
     * the product location-managed, so its legacy amount first moves once into an online-store row:
     * the shop keeps selling the same units and nothing is counted twice.
     *
     * @param  Collection<int, array{line: ProductCart, ordinal: int, condition: string, note: ?string}>  $intact
     */
    private function restockIntactUnits(Collection $intact, int $storeId): void
    {
        $onlineStoreId = (int) Store::query()->where('system_key', 'online-store')->value('id');
        $quantities = $intact->countBy(fn (array $unit): int => (int) $unit['line']->product_id)->sortKeys();
        foreach ($quantities as $productId => $quantity) {
            // A receipt at another location may have moved the legacy amount while we waited.
            $product = Product::query()->whereKey($productId)->lockForUpdate()->firstOrFail();
            if (! StoreStockBalance::query()->where('product_id', $productId)->lockForUpdate()->exists()) {
                if ($storeId === $onlineStoreId) {
                    $product->increment('amount', $quantity);
                    Product::query()->whereKey($productId)->where('status', 'out_of_stock')->update(['status' => 'active']);

                    continue;
                }
                if ((int) $product->amount > 0) {
                    StoreStockBalance::query()->create(['product_id' => $productId, 'store_id' => $onlineStoreId, 'quantity' => (int) $product->amount]);
                }
                $product->forceFill(['amount' => 0])->save();
                Product::query()->whereKey($productId)->where('status', 'out_of_stock')->update(['status' => 'active']);
            }
            $balance = StoreStockBalance::query()->lockForUpdate()->firstOrCreate(
                ['product_id' => $productId, 'store_id' => $storeId],
                ['quantity' => 0, 'reserved_quantity' => 0],
            );
            StoreStockBalance::query()->whereKey($balance->id)->increment('quantity', $quantity, ['updated_at' => now()]);
        }
    }

    /** The gross purchase price of one unit, as returned damage uses (ADR 0011, 2026-12-16). */
    private static function grossUnitAmount(ProductCart $line): string
    {
        $price = $line->product_snapshot['price'] ?? ((int) $line->count > 0 ? (float) $line->sum_price / (int) $line->count : 0);

        return number_format((float) $price, 2, '.', '');
    }
}
