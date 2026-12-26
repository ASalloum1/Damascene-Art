<?php

namespace App\Services\returns;

use App\Models\DamagedInventoryUnit;
use App\Models\InStoreSale;
use App\Models\InStoreSaleReturn;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\shared\OrderRefundPriceAllocator;
use App\Services\treasury\FinancialReportService;
use App\Support\BusinessDay;
use App\Support\ReturnWindow;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class InStoreSaleReturnService
{
    use LocksReturnStore;

    public function __construct(private readonly OrderRefundPriceAllocator $allocator, private readonly FinancialReportService $treasury) {}

    public function lookup(Store $store, int $saleId): array
    {
        $sale = InStoreSale::findOrFail($saleId);
        $this->ensureOpen($store, $sale);

        return $this->summary($sale) + [
            'items' => $this->lines($sale),
            'treasury_balance' => $this->money($this->treasury->balanceCentsForStore($store->id)),
        ];
    }

    public function recent(Store $store): array
    {
        $now = CarbonImmutable::now();

        $sales = InStoreSale::where('store_id', $store->id)
            ->whereBetween('confirmed_at', [ReturnWindow::opensFrom($now), $now])
            ->with(['items' => fn ($items) => $items->orderBy('id')])
            ->latest('confirmed_at')->latest('id')->get();
        $returned = DB::table('in_store_sale_acceptances')
            ->whereIn('sale_item_id', $sales->flatMap(fn ($sale) => $sale->items->modelKeys())->all())
            ->selectRaw('sale_item_id, count(*) as pieces')->groupBy('sale_item_id')->pluck('pieces', 'sale_item_id');

        // A customer without the receipt is found by what they bought.
        return $sales->map(fn (InStoreSale $sale) => $this->summary($sale) + [
            'items' => $sale->items->map(fn ($line) => [
                'product_id' => $line->product_id, 'product_name' => $line->product_name,
                'quantity' => $line->quantity, 'returned' => (int) ($returned[$line->id] ?? 0),
            ])->all(),
        ])->all();
    }

    private function ensureOpen(Store $store, InStoreSale $sale, ?CarbonImmutable $now = null): void
    {
        if ($sale->store_id !== $store->id) {
            abort(response()->json(['code' => 'pos_wrong_store', 'message' => 'Return this sale at the selling branch.'], 403));
        }
        $now ??= CarbonImmutable::now();
        if ($sale->confirmed_at->gt($now) || ! ReturnWindow::isOpen($sale->confirmed_at, $now)) {
            abort(response()->json(['code' => 'pos_expired', 'message' => 'The return window for this sale is closed.'], 409));
        }
    }

    private function summary(InStoreSale $sale): array
    {
        return [
            'id' => $sale->id,
            'sale_number' => $sale->invoiceNumber(),
            'confirmed_at' => $sale->confirmed_at->toIso8601String(),
            'timezone' => BusinessDay::timezone(),
            'total' => $sale->total,
        ];
    }

    private function lines(InStoreSale $sale): array
    {
        $lines = $sale->items()->orderBy('id')->get();
        $subtotal = $lines->sum(fn ($line) => $this->cents($line->line_total));
        $total = $this->cents($sale->total);
        $discount = $this->cents($sale->coupon_discount);
        $hasCoupon = $sale->coupon_id !== null || $sale->coupon_code !== null || $discount !== 0;
        if ($lines->isEmpty() || $total < 0 || $subtotal !== $this->cents($sale->subtotal)
            || ($hasCoupon && ($discount < 0 || $subtotal - $discount !== $total))
            || $lines->contains(fn ($line) => $line->quantity < 1 || $this->cents($line->unit_price) < 0
                || $this->cents($line->unit_price) * $line->quantity !== $this->cents($line->line_total))) {
            abort(response()->json(['code' => 'pos_amounts', 'message' => 'The saved invoice amounts need review.'], 422));
        }
        $accepted = DB::table('in_store_sale_acceptances')->whereIn('sale_item_id', $lines->modelKeys())
            ->get()->keyBy(fn ($row) => $row->sale_item_id.':'.$row->unit_ordinal);
        $shares = $this->allocator->allocatePos($lines->map(fn ($line) => [
            'line_id' => $line->id, 'quantity' => $line->quantity, 'unit_price' => $line->unit_price,
        ])->all(), $sale->total);

        return $lines->map(fn ($line) => [
            'id' => $line->id, 'product_id' => $line->product_id, 'product_name' => $line->product_name,
            'quantity' => $line->quantity, 'unit_price' => $line->unit_price,
            'units' => collect($shares[$line->id])->map(fn ($share, $index) => [
                'unit_ordinal' => $index + 1, 'share' => $share,
                'returned' => $accepted->has($line->id.':'.($index + 1)),
            ])->all(),
        ])->all();
    }

    public function drafts(Store $store): array
    {
        return InStoreSaleReturn::where('store_id', $store->id)->where('status', 'draft')
            ->with(['items', 'sale'])->latest('id')->get()->map(function (InStoreSaleReturn $return): array {
                $start = $return->sale->confirmed_at;

                return $this->receipt($return) + [
                    'return_expired_on' => ReturnWindow::isOpen($start)
                        ? null
                        : ReturnWindow::endsAt($start)->setTimezone(BusinessDay::timezone())->toDateString(),
                ];
            })->all();
    }

    private function receipt(InStoreSaleReturn $return): array
    {
        return [
            'id' => $return->id, 'revision' => $return->revision, 'status' => $return->status,
            'sale_id' => $return->in_store_sale_id, 'sale_number' => $return->sale->invoiceNumber(),
            'created_at' => $return->created_at->toIso8601String(),
            'actual_paid' => $return->actual_paid, 'confirmed_at' => $return->confirmed_at?->toIso8601String(),
            'items' => $return->items->map(fn ($item) => $item->only(['sale_item_id', 'unit_ordinal', 'outcome', 'rejected_condition', 'share', 'amount']))->all(),
        ];
    }

    private function checkDraft(InStoreSaleReturn $return, int $revision): void
    {
        if ($return->status !== 'draft' || $return->revision !== $revision) {
            abort(response()->json(['code' => 'pos_stale', 'message' => 'This draft has changed. Reopen it.'], 409));
        }
    }

    public function discard(Store $store, int $id, int $revision): void
    {
        DB::transaction(function () use ($store, $id, $revision) {
            $this->lockStore($store);
            $return = InStoreSaleReturn::where('store_id', $store->id)->lockForUpdate()->findOrFail($id);
            $this->checkDraft($return, $revision);
            $return->delete();
        });
    }

    public function save(Store $store, User $actor, array $data, ?int $id): array
    {
        return DB::transaction(function () use ($store, $actor, $data, $id) {
            $this->lockStore($store);
            $sale = InStoreSale::lockForUpdate()->findOrFail($data['sale_id']);
            $this->ensureOpen($store, $sale);
            if ($id) {
                $return = InStoreSaleReturn::where('store_id', $store->id)->where('in_store_sale_id', $sale->id)
                    ->lockForUpdate()->findOrFail($id);
                $this->checkDraft($return, (int) $data['revision']);
                $return->increment('revision');
                $return->items()->delete();
            } else {
                $return = InStoreSaleReturn::create([
                    'in_store_sale_id' => $sale->id, 'store_id' => $store->id, 'created_by_user_id' => $actor->id,
                    'status' => 'draft', 'revision' => 1,
                ]);
            }
            $lines = collect($this->lines($sale))->keyBy('id');
            $seen = [];
            foreach ($data['items'] as $item) {
                $lineId = (int) $item['sale_item_id'];
                $ordinal = (int) $item['unit_ordinal'];
                $unit = $lines->get($lineId)['units'][$ordinal - 1] ?? null;
                abort_if(! $unit || isset($seen[$lineId][$ordinal]), 422, 'Invalid sale unit.');
                $this->ensureAvailable($unit, $lines->get($lineId));
                $seen[$lineId][$ordinal] = true;
                $limit = $item['outcome'] === 'rejected' ? '0.00' : $unit['share'];
                $item['amount'] = $this->money($this->checkedAmount($item['amount'] ?? $limit, $limit));
                $return->items()->create($item + ['share' => $unit['share']]);
            }

            return $this->receipt($return);
        });
    }

    private function ensureAvailable(?array $unit, ?array $line): void
    {
        if (! $unit || $unit['returned']) {
            abort(response()->json(['code' => 'pos_unavailable', 'message' => 'This unit can no longer be returned.'], 409));
        }
        if (! $line['product_id']) {
            abort(response()->json(['code' => 'pos_product_deleted', 'message' => 'This product was deleted and cannot be returned.'], 409));
        }
    }

    private function checkedAmount(string $amount, string $limit): int
    {
        $cents = $this->cents($amount);
        if ($cents < 0 || $cents > $this->cents($limit)) {
            abort(response()->json(['code' => 'pos_share', 'message' => 'The refund must be within the piece’s share.'], 422));
        }

        return $cents;
    }

    private function cents(string $amount): int
    {
        [$whole, $fraction] = array_pad(explode('.', $amount), 2, '');

        return (int) ($whole.str_pad($fraction, 2, '0'));
    }

    private function money(int $cents): string
    {
        return ($cents < 0 ? '-' : '').intdiv(abs($cents), 100).'.'.str_pad((string) (abs($cents) % 100), 2, '0', STR_PAD_LEFT);
    }

    public function confirm(Store $store, User $actor, int $id, int $revision): array
    {
        $saleId = InStoreSaleReturn::where('store_id', $store->id)->findOrFail($id)->in_store_sale_id;

        return DB::transaction(function () use ($store, $actor, $id, $revision, $saleId) {
            $this->lockStore($store);
            $sale = InStoreSale::where('store_id', $store->id)->lockForUpdate()->findOrFail($saleId);
            $return = InStoreSaleReturn::where('store_id', $store->id)->where('in_store_sale_id', $saleId)
                ->lockForUpdate()->findOrFail($id);
            if ($return->status === 'confirmed') {
                return $this->receipt($return) + ['replayed' => true];
            }
            $this->checkDraft($return, $revision);
            $items = $return->items()->orderBy('id')->lockForUpdate()->get();
            $accepted = $items->where('outcome', '!=', 'rejected');
            $now = CarbonImmutable::now();
            $this->ensureOpen($store, $sale, $now);
            $lines = collect($this->lines($sale))->keyBy('id');
            $paid = 0;
            $restock = [];
            $damaged = [];
            foreach ($accepted as $item) {
                $line = $lines->get($item->sale_item_id);
                $unit = $line['units'][$item->unit_ordinal - 1] ?? null;
                $this->ensureAvailable($unit, $line);
                abort_if($item->share !== $unit['share'], 409);
                $paid += $this->checkedAmount($item->amount, $unit['share']);
                if ($item->outcome === 'damaged') {
                    $damaged[] = $line;

                    continue;
                }
                $product = $line['product_id'];
                $restock[$product] = ($restock[$product] ?? 0) + 1;
            }

            if ($paid > 0 && $paid > $this->treasury->balanceCentsForStore($store->id)) {
                abort(response()->json(['code' => 'pos_cash', 'message' => 'The refund exceeds branch cash.'], 409));
            }

            DB::table('in_store_sale_acceptances')->insert($accepted->map(fn ($item) => [
                'return_item_id' => $item->id, 'sale_item_id' => $item->sale_item_id, 'unit_ordinal' => $item->unit_ordinal,
            ])->all());
            ksort($restock);
            foreach ($restock as $product => $quantity) {
                StoreStockBalance::firstOrCreate(['store_id' => $store->id, 'product_id' => $product], ['quantity' => 0])
                    ->increment('quantity', $quantity);
            }
            foreach ($damaged as $line) {
                DamagedInventoryUnit::create([
                    'product_id' => $line['product_id'], 'product_name' => $line['product_name'],
                    'unit_amount' => $line['unit_price'], 'classification_reason' => 'in_store_sale_return',
                    'classified_by_user_id' => $actor->id, 'classified_store_id' => $store->id,
                    'current_store_id' => $store->id, 'status' => 'damaged',
                ]);
            }
            $return->update(['status' => 'confirmed', 'confirmed_at' => $now, 'confirmed_by_user_id' => $actor->id, 'actual_paid' => $this->money($paid)]);
            if ($paid > 0) {
                TreasuryMovement::create([
                    'store_id' => $store->id, 'movement_type' => 'pos_return_refund',
                    'source_type' => 'in_store_sale_return', 'source_id' => $return->id,
                    'signed_amount' => $this->money(-$paid), 'recorded_by_user_id' => $actor->id, 'posted_at' => $now,
                ]);
            }

            return $this->receipt($return->refresh()) + ['replayed' => false];
        });
    }
}
