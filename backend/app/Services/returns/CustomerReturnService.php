<?php

namespace App\Services\returns;

use App\Models\Cart;
use App\Models\CustomerReturnRequest;
use App\Models\CustomerReturnRequestItem;
use App\Models\CustomerReturnUnitAcceptance;
use App\Models\CustomerReturnVisit;
use App\Models\CustomerReturnVisitItem;
use App\Models\DamagedInventoryUnit;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\messaging\FulfillmentStatusAnnouncer;
use App\Services\shared\OrderRefundPriceAllocator;
use App\Support\ApiPresenter;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class CustomerReturnService
{
    use LocksReturnStore;

    private const SHIPPING_REFUND_REASONS = ['store_error', 'arrival_damage'];

    public function __construct(
        private readonly OrderRefundPriceAllocator $priceAllocator,
        private readonly FulfillmentStatusAnnouncer $statusAnnouncer,
    ) {}

    /** @return array<string, mixed> */
    public function lookupOrder(string $orderNumber, Store $store): array
    {
        return DB::transaction(function () use ($orderNumber, $store): array {
            $order = $this->lockOrderByNumber($orderNumber, ['productCarts', 'shipping']);

            if (! $order) {
                throw new HttpException(404, 'The online order was not found.');
            }

            if (ApiPresenter::normalizeOrderStatus($order->status) !== 'completed') {
                throw ValidationException::withMessages([
                    'order_status' => 'Only delivered orders can be returned.',
                ]);
            }
            $this->assertReturnWindowOpen($order);

            $lines = $order->productCarts->sortBy('id')->values();
            $this->ensureRefundableUnitPrices($order, $lines);

            return [
                'id' => (int) $order->id,
                'order_number' => $order->order_number,
                'status' => $order->status,
                'status_label' => ApiPresenter::orderStatusLabel($order->status),
                'payment_method' => $order->payment_method,
                'shipping_fee' => $order->shipping?->shipping_fee === null ? null : (float) $order->shipping->shipping_fee,
                'agreed_shipping_price' => $order->shipping?->agreed_shipping_price === null ? null : (float) $order->shipping->agreed_shipping_price,
                // #297: after the window only the units promised inside it stay redeemable.
                'return_window' => OrderReturnWindow::summary($order),
                'return_request' => $this->mapBranchRequest(CustomerReturnRequest::query()
                    ->with('items.productCart')
                    ->where('cart_id', $order->id)
                    ->where('status', 'open')
                    ->latest('submitted_at')
                    ->first()),
                'treasury_balance' => (float) DB::table('treasury_movements')->where('store_id', $store->id)->sum('signed_amount'),
                'items' => $lines->map(fn (ProductCart $line): array => $this->mapLookupLine($line))->all(),
            ];
        });
    }

    /** @return array{drafts: array<int, array<string, mixed>>} */
    public function drafts(Store $store): array
    {
        $drafts = CustomerReturnVisit::query()
            ->with(['order.shipping', 'order.productCarts', 'store', 'returnRequest', 'items'])
            ->where('store_id', $store->id)
            ->where('status', 'draft')
            ->orderBy('created_at')
            ->get();

        // Check the promise exception for the whole list in one query, including cross-branch promises.
        $promised = $this->openPromiseKeys($drafts->pluck('items')->collapse()->pluck('product_cart_id')->unique());

        return ['drafts' => $drafts->map(function (CustomerReturnVisit $visit) use ($promised): array {
            $window = OrderReturnWindow::summary($visit->order);
            $expired = $window && ! $window['open'] && ! $this->onlyPromisedUnits($promised, $visit->items);

            return $this->mapVisit($visit) + ['return_expired_on' => $expired ? $window['ends_on'] : null];
        })->all()];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function createDraft(Store $store, User $user, array $data): array
    {
        return DB::transaction(function () use ($store, $user, $data): array {
            $order = $this->lockOrderByNumber($data['order_number'], 'productCarts');

            if (! $order) {
                throw new HttpException(404, 'The online order was not found.');
            }

            if (ApiPresenter::normalizeOrderStatus($order->status) !== 'completed') {
                throw ValidationException::withMessages([
                    'order_status' => 'Only delivered orders can be returned.',
                ]);
            }
            $this->assertReturnWindowOpen($order, $data['items']);

            $productCarts = $order->productCarts->sortBy('id')->keyBy('id');
            $this->ensureRefundableUnitPrices($order, $productCarts->values());

            $returnRequest = null;
            if (! empty($data['return_request_id'])) {
                $returnRequest = CustomerReturnRequest::query()
                    ->whereKey((int) $data['return_request_id'])
                    ->where('cart_id', $order->id)
                    ->where('status', 'open')
                    ->lockForUpdate()
                    ->first();
                if (! $returnRequest) {
                    throw ValidationException::withMessages([
                        'return_request_id' => 'Select an open return request for this order.',
                    ]);
                }
            }

            $seenUnits = [];
            foreach ($data['items'] as $index => $item) {
                $line = $productCarts->get((int) $item['product_cart_id']);
                if (! $line) {
                    throw ValidationException::withMessages([
                        "items.{$index}.product_cart_id" => 'The item does not belong to this order.',
                    ]);
                }

                $ordinal = (int) $item['unit_ordinal'];
                if ($ordinal < 1 || $ordinal > (int) $line->count) {
                    throw ValidationException::withMessages([
                        "items.{$index}.unit_ordinal" => 'The unit number is outside the purchased quantity.',
                    ]);
                }

                $unitKey = $line->id.':'.$ordinal;
                if (isset($seenUnits[$unitKey])) {
                    throw ValidationException::withMessages([
                        "items.{$index}.unit_ordinal" => 'A purchased unit can only appear once in a visit.',
                    ]);
                }
                $seenUnits[$unitKey] = true;
                $this->validateDraftUnit($line, $ordinal, $item);

                $accepted = CustomerReturnUnitAcceptance::query()
                    ->where('product_cart_id', $line->id)
                    ->where('unit_ordinal', $ordinal)
                    ->exists();
                if ($accepted && in_array($item['decision'], ['accepted_sellable', 'accepted_damaged'], true)) {
                    throw ValidationException::withMessages([
                        "items.{$index}.unit_ordinal" => 'This purchased unit has already been accepted for return.',
                    ]);
                }

                if (! empty($item['return_request_item_id'])) {
                    $requestItem = $returnRequest?->items()
                        ->whereKey((int) $item['return_request_item_id'])
                        ->where('product_cart_id', $line->id)
                        ->where('unit_ordinal', $ordinal)
                        ->whereIn('status', ['requested', 'promised'])
                        ->first();
                    if (! $requestItem) {
                        throw ValidationException::withMessages([
                            "items.{$index}.return_request_item_id" => 'The requested unit does not match this return order or is already closed.',
                        ]);
                    }
                }
            }

            $visit = CustomerReturnVisit::query()->create([
                'cart_id' => $order->id,
                'store_id' => $store->id,
                'customer_return_request_id' => $returnRequest?->id,
                'status' => 'draft',
                'created_by_user_id' => $user->id,
            ]);

            foreach ($data['items'] as $item) {
                /** @var ProductCart $line */
                $line = $productCarts->get((int) $item['product_cart_id']);
                $snapshot = $line->product_snapshot;
                $ordinal = (int) $item['unit_ordinal'];
                $refundablePrices = $snapshot['refundable_unit_prices'];

                CustomerReturnVisitItem::query()->create([
                    'customer_return_visit_id' => $visit->id,
                    'product_cart_id' => $line->id,
                    'unit_ordinal' => $ordinal,
                    'customer_return_request_item_id' => $item['return_request_item_id'] ?? null,
                    'fulfills_visit_item_id' => in_array($item['decision'], ['accepted_sellable', 'accepted_damaged'], true) ? ($item['fulfills_visit_item_id'] ?? null) : null,
                    'product_snapshot' => $snapshot,
                    'gross_unit_amount' => $this->formatCents($this->toCents($snapshot['price'])),
                    'refundable_amount' => $refundablePrices[$ordinal - 1],
                    'refund_amount' => $this->pieceRefund($item, $refundablePrices[$ordinal - 1]),
                    'decision' => $item['decision'],
                    'reason' => $item['reason'],
                    'note' => $item['note'] ?? null,
                ]);
            }

            return $this->mapVisit($visit->fresh(['order', 'store', 'items']));
        });
    }

    /** @param array<int, array<string, mixed>> $items */
    private function reconcileDraftItems(CustomerReturnVisit $visit, Cart $order, array $items): void
    {
        $existing = $visit->items()->lockForUpdate()->get()->keyBy(fn ($item) => $item->product_cart_id.':'.$item->unit_ordinal);
        $seen = [];
        foreach ($items as $input) {
            $line = $order->productCarts->firstWhere('id', (int) $input['product_cart_id']);
            $ordinal = (int) $input['unit_ordinal'];
            $key = $input['product_cart_id'].':'.$ordinal;
            if (! $line || $ordinal < 1 || $ordinal > (int) $line->count || isset($seen[$key])) {
                throw ValidationException::withMessages(['items' => 'Select each purchased unit at most once.']);
            }
            $seen[$key] = true;
            $this->validateDraftUnit($line, $ordinal, $input);
            $requestItemId = $input['return_request_item_id'] ?? null;
            if ($requestItemId && ! CustomerReturnRequestItem::query()->whereKey($requestItemId)
                ->where('customer_return_request_id', $visit->customer_return_request_id)
                ->where('product_cart_id', $line->id)->where('unit_ordinal', $ordinal)
                ->whereIn('status', ['requested', 'promised'])->exists()) {
                throw ValidationException::withMessages(['items' => 'The return request item no longer matches this unit.']);
            }
            $snapshot = $line->product_snapshot;
            $item = $existing->get($key) ?? new CustomerReturnVisitItem([
                'customer_return_visit_id' => $visit->id,
                'product_cart_id' => $line->id,
                'unit_ordinal' => $ordinal,
                'product_snapshot' => $snapshot,
                'gross_unit_amount' => $this->formatCents($this->toCents($snapshot['price'])),
                'refundable_amount' => $snapshot['refundable_unit_prices'][$ordinal - 1],
            ]);
            $item->fill([
                'refund_amount' => $this->pieceRefund($input, $item->refundable_amount),
                'decision' => $input['decision'], 'reason' => $input['reason'], 'note' => $input['note'] ?? null,
                'customer_return_request_item_id' => $requestItemId,
                'fulfills_visit_item_id' => in_array($input['decision'], ['accepted_sellable', 'accepted_damaged'], true) ? ($input['fulfills_visit_item_id'] ?? null) : null,
            ])->save();
        }
        foreach ($existing as $key => $item) {
            if (! isset($seen[$key])) {
                $item->delete();
            }
        }
    }

    private function pieceRefund(array $item, string $share): ?string
    {
        if (! isset($item['refund_amount'])) {
            return null;
        }
        $amount = $this->toCents($item['refund_amount']);
        if (! in_array($item['decision'], ['accepted_sellable', 'accepted_damaged'], true)
            || $amount < 0 || $amount > $this->toCents($share)) {
            abort(response()->json(['code' => 'pos_share', 'message' => 'The refund must be within the piece’s share.'], 422));
        }

        return $this->formatCents($amount);
    }

    private function validateDraftUnit(ProductCart $line, int $ordinal, array $input): void
    {
        $accepted = in_array($input['decision'], ['accepted_sellable', 'accepted_damaged'], true);
        if ($accepted && CustomerReturnUnitAcceptance::query()->where('product_cart_id', $line->id)->where('unit_ordinal', $ordinal)->exists()) {
            throw ValidationException::withMessages(['items' => 'This purchased unit has already been accepted.']);
        }
        $promiseId = $input['fulfills_visit_item_id'] ?? null;
        $openPromise = CustomerReturnVisitItem::query()->where('product_cart_id', $line->id)->where('unit_ordinal', $ordinal)
            ->where('decision', 'promised')->whereNull('promise_resolution')
            ->whereHas('visit', fn ($query) => $query->where('status', 'confirmed'))->first();
        if (($input['decision'] === 'promised' && $openPromise)
            || ($accepted && $openPromise && (int) $promiseId !== (int) $openPromise->id)) {
            throw ValidationException::withMessages(['items' => 'Select the existing open promise for this unit.']);
        }
        if ($promiseId && (! $accepted || ! CustomerReturnVisitItem::query()->whereKey($promiseId)
            ->where('product_cart_id', $line->id)->where('unit_ordinal', $ordinal)
            ->where('decision', 'promised')->whereNull('promise_resolution')
            ->whereHas('visit', fn ($query) => $query->where('status', 'confirmed'))->exists())) {
            throw ValidationException::withMessages(['items' => 'The promised unit is no longer open for return.']);
        }
    }

    /**
     * Delete an unconfirmed draft of this branch with its unit decisions. A draft never moved
     * stock or cash, so nothing else changes; its units can be inspected again in a new draft.
     */
    public function deleteDraft(Store $store, int $visitId): int
    {
        return DB::transaction(function () use ($store, $visitId): int {
            $visit = CustomerReturnVisit::query()->whereKey($visitId)->where('store_id', $store->id)->lockForUpdate()->first();
            if (! $visit) {
                throw new HttpException(404, 'The return draft was not found.');
            }
            if ($visit->status !== 'draft') {
                throw new HttpException(409, 'Only a draft return can be deleted.');
            }

            CustomerReturnVisitItem::query()->where('customer_return_visit_id', $visit->id)->delete();
            $visit->delete();

            return (int) $visit->id;
        });
    }

    /** @param array<string, mixed> $data @return array<string, mixed> */
    public function updateDraft(Store $store, int $visitId, array $data): array
    {
        $candidate = CustomerReturnVisit::query()->whereKey($visitId)->where('store_id', $store->id)->firstOrFail();

        return DB::transaction(function () use ($store, $candidate, $visitId, $data): array {
            $order = Cart::query()->with(['productCarts', 'shipping'])->whereKey($candidate->cart_id)->lockForUpdate()->firstOrFail();
            $visit = CustomerReturnVisit::query()->whereKey($visitId)->where('store_id', $store->id)->lockForUpdate()->firstOrFail();
            if ($visit->status !== 'draft') {
                throw new HttpException(409, 'Only a draft return can be edited.');
            }
            if (ApiPresenter::normalizeOrderStatus($order->status) !== 'completed') {
                throw ValidationException::withMessages(['order' => 'Only delivered orders can be returned.']);
            }
            $this->assertReturnWindowOpen($order, $data['items']);
            $this->assertReviewedDraft($visit, $data);
            $this->reconcileDraftItems($visit, $order, $data['items']);

            return $this->mapVisit($visit->fresh(['order', 'store', 'returnRequest', 'items']));
        });
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function confirmVisit(Store $store, User $user, int $visitId, array $data): array
    {
        $candidate = CustomerReturnVisit::query()->whereKey($visitId)->first();
        if (! $candidate || (int) $candidate->store_id !== (int) $store->id) {
            throw new HttpException(404, 'The return draft was not found.');
        }

        $acceptedUnits = false;
        $confirmed = DB::transaction(function () use ($store, $user, $visitId, $candidate, $data, &$acceptedUnits): array {
            $this->lockStore($store);

            $order = Cart::query()->with(['productCarts', 'shipping'])->whereKey($candidate->cart_id)->lockForUpdate()->first();
            if (! $order) {
                throw new HttpException(404, 'The online order was not found.');
            }

            $visit = CustomerReturnVisit::query()
                ->whereKey($visitId)
                ->where('store_id', $store->id)
                ->lockForUpdate()
                ->first();
            if (! $visit) {
                throw new HttpException(404, 'The return draft was not found.');
            }

            if ($visit->status === 'confirmed') {
                return $this->mapVisit($visit->load(['order', 'store', 'items']));
            }

            if ($visit->status !== 'draft') {
                throw new HttpException(409, 'Only a draft return can be confirmed.');
            }

            if (ApiPresenter::normalizeOrderStatus($order->status) !== 'completed') {
                throw ValidationException::withMessages(['order' => 'Only delivered orders can be returned.']);
            }

            $this->assertReviewedDraft($visit, $data);

            $items = CustomerReturnVisitItem::query()
                ->where('customer_return_visit_id', $visit->id)
                ->with('productCart')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            $this->assertReturnWindowOpen($order, $items);
            if ($items->isEmpty()) {
                throw ValidationException::withMessages([
                    'items' => 'Add at least one inspected unit before confirming the return.',
                ]);
            }

            $orderLineIds = $order->productCarts->pluck('id')->map(fn (int|string $id): int => (int) $id)->all();
            $existingAcceptances = CustomerReturnUnitAcceptance::query()
                ->whereIn('product_cart_id', $orderLineIds)
                ->with('visitItem')
                ->get();
            $acceptedItems = $items->whereIn('decision', ['accepted_sellable', 'accepted_damaged'])->values();

            foreach ($items as $item) {
                if (! $item->productCart || (int) $item->productCart->cart_id !== (int) $order->id) {
                    throw ValidationException::withMessages([
                        'items' => 'A return item no longer belongs to its saved order.',
                    ]);
                }

                if ($item->customer_return_request_item_id && ! CustomerReturnRequestItem::query()
                    ->whereKey($item->customer_return_request_item_id)
                    ->where('customer_return_request_id', $visit->customer_return_request_id)
                    ->where('product_cart_id', $item->product_cart_id)
                    ->where('unit_ordinal', $item->unit_ordinal)
                    ->whereIn('status', ['requested', 'promised'])
                    ->lockForUpdate()->exists()) {
                    throw ValidationException::withMessages(['items' => 'The return request item is no longer open.']);
                }

                $openPromise = CustomerReturnVisitItem::query()
                    ->where('product_cart_id', $item->product_cart_id)
                    ->where('unit_ordinal', $item->unit_ordinal)
                    ->where('decision', 'promised')
                    ->whereHas('visit', fn ($query) => $query->where('status', 'confirmed'))
                    ->whereNull('promise_resolution')
                    ->whereKeyNot($item->id)
                    ->lockForUpdate()
                    ->first();

                if ($item->decision === 'promised' && ($openPromise || $existingAcceptances->contains(fn (CustomerReturnUnitAcceptance $acceptance): bool => (int) $acceptance->product_cart_id === (int) $item->product_cart_id && (int) $acceptance->unit_ordinal === (int) $item->unit_ordinal))) {
                    throw ValidationException::withMessages([
                        'items' => 'This purchased unit is already accepted or promised in another return.',
                    ]);
                }

                if (in_array($item->decision, ['accepted_sellable', 'accepted_damaged'], true)) {
                    $alreadyAccepted = $existingAcceptances->contains(fn (CustomerReturnUnitAcceptance $acceptance): bool => (int) $acceptance->product_cart_id === (int) $item->product_cart_id && (int) $acceptance->unit_ordinal === (int) $item->unit_ordinal);
                    if ($alreadyAccepted) {
                        throw new HttpException(409, 'A purchased unit can only be accepted once. Refresh the order before continuing.');
                    }

                    if ($openPromise && (int) $item->fulfills_visit_item_id !== (int) $openPromise->id) {
                        throw ValidationException::withMessages([
                            'items' => 'Select the existing promised unit when it is returned.',
                        ]);
                    }

                    if ($item->fulfills_visit_item_id) {
                        if (! $openPromise || (int) $openPromise->id !== (int) $item->fulfills_visit_item_id) {
                            throw ValidationException::withMessages([
                                'items' => 'The promised unit is no longer open for return.',
                            ]);
                        }
                    }

                    if (! $item->productCart->product_id) {
                        throw ValidationException::withMessages([
                            'items' => 'A product in this order is no longer available for inventory receipt.',
                        ]);
                    }
                }
            }

            $refund = $this->shippingRefund($order, $existingAcceptances, $acceptedItems);
            $shippingDueCents = $this->toCents($refund['due']);
            $merchandiseDueCents = $acceptedItems->sum(fn (CustomerReturnVisitItem $item): int => $this->toCents($item->refundable_amount));
            $dueCents = $merchandiseDueCents + $shippingDueCents;
            $actualPaidCents = $this->pieceRefundTotal($acceptedItems) + $shippingDueCents;

            if (isset($data['actual_paid']) && $this->toCents($data['actual_paid']) !== $actualPaidCents) {
                throw ValidationException::withMessages([
                    'actual_paid' => 'The payout must match the saved piece refunds plus shipping due.',
                ]);
            }

            $treasuryBalanceCents = $this->toCents(DB::table('treasury_movements')->where('store_id', $store->id)->sum('signed_amount'));
            if ($actualPaidCents > max(0, $treasuryBalanceCents)) {
                throw new HttpException(409, 'The branch treasury balance is below the requested refund.');
            }

            $sellableItems = $acceptedItems->where('decision', 'accepted_sellable');
            $productIds = $sellableItems->pluck('productCart.product_id')->map(fn (int|string $id): int => (int) $id)->unique()->sort()->values();
            foreach ($productIds as $productId) {
                StoreStockBalance::query()->firstOrCreate(
                    ['product_id' => $productId, 'store_id' => $store->id],
                    ['quantity' => 0, 'reserved_quantity' => 0],
                );
            }
            $balances = $productIds->isEmpty()
                ? collect()
                : StoreStockBalance::query()
                    ->where('store_id', $store->id)
                    ->whereIn('product_id', $productIds)
                    ->orderBy('product_id')
                    ->orderBy('store_id')
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('product_id');

            foreach ($items as $item) {
                if (in_array($item->decision, ['accepted_sellable', 'accepted_damaged'], true)) {
                    CustomerReturnUnitAcceptance::query()->create([
                        'product_cart_id' => $item->product_cart_id,
                        'unit_ordinal' => $item->unit_ordinal,
                        'customer_return_visit_item_id' => $item->id,
                        'store_id' => $store->id,
                        'decision' => $item->decision,
                        'refundable_amount' => $item->refundable_amount,
                        'accepted_at' => now(),
                    ]);

                    if ($item->decision === 'accepted_sellable') {
                        $balance = $balances->get((int) $item->productCart->product_id);
                        if (! $balance) {
                            throw new HttpException(409, 'The receiving branch inventory balance could not be locked.');
                        }

                        StoreStockBalance::query()->whereKey($balance->id)->increment('quantity', 1, ['updated_at' => now()]);
                    } else {
                        $snapshot = $item->product_snapshot;
                        DamagedInventoryUnit::query()->create([
                            'product_id' => $item->productCart->product_id,
                            'product_cart_id' => $item->product_cart_id,
                            'customer_return_visit_item_id' => $item->id,
                            'product_name' => (string) ($snapshot['name'] ?? 'Returned damaged item'),
                            'product_image' => $snapshot['image'] ?? null,
                            'unit_amount' => $item->gross_unit_amount,
                            'classification_reason' => $item->reason,
                            'classified_by_user_id' => $user->id,
                            'classified_store_id' => $store->id,
                            'current_store_id' => $store->id,
                            'status' => 'damaged',
                        ]);
                    }
                }

                if ($item->fulfills_visit_item_id && in_array($item->decision, ['accepted_sellable', 'accepted_damaged'], true)) {
                    $fulfilledPromise = CustomerReturnVisitItem::query()->whereKey($item->fulfills_visit_item_id)->first();
                    CustomerReturnVisitItem::query()->whereKey($item->fulfills_visit_item_id)->update([
                        'promise_resolution' => 'fulfilled',
                        'promise_resolved_by_user_id' => $user->id,
                        'promise_resolved_at' => now(),
                        'fulfilled_by_visit_item_id' => $item->id,
                        'updated_at' => now(),
                    ]);
                    if ($fulfilledPromise?->customer_return_request_item_id) {
                        CustomerReturnRequestItem::query()->whereKey($fulfilledPromise->customer_return_request_item_id)->update(['status' => 'received', 'updated_at' => now()]);
                    }
                }

                if ($item->customer_return_request_item_id) {
                    $requestStatus = match ($item->decision) {
                        'accepted_sellable', 'accepted_damaged' => 'received',
                        'rejected' => 'rejected',
                        'promised' => 'promised',
                        default => null,
                    };
                    if ($requestStatus) {
                        CustomerReturnRequestItem::query()->whereKey($item->customer_return_request_item_id)->update(['status' => $requestStatus, 'updated_at' => now()]);
                    }
                }
            }

            // A customer can submit a request after the branch has saved its draft.
            $request = CustomerReturnRequest::query()->where('cart_id', $order->id)->where('status', 'open')->lockForUpdate()->first();
            if ($request) {
                foreach ($acceptedItems->whereNull('customer_return_request_item_id') as $item) {
                    $request->items()
                        ->where('product_cart_id', $item->product_cart_id)
                        ->where('unit_ordinal', $item->unit_ordinal)
                        ->whereIn('status', ['requested', 'promised'])
                        ->update(['status' => 'received']);
                }
                if (! $request->items()->whereNotIn('status', ['received', 'rejected', 'retained', 'closed'])->exists()) {
                    $request->forceFill(['status' => 'closed', 'closed_at' => now()])->save();
                }
            }

            $now = now();
            $visit->forceFill([
                'status' => 'confirmed',
                'merchandise_due_amount' => $this->formatCents($merchandiseDueCents),
                'shipping_due_amount' => $this->formatCents($shippingDueCents),
                'due_amount' => $this->formatCents($dueCents),
                'actual_paid' => $this->formatCents($actualPaidCents),
                'shipping_claimed_at' => $refund['qualifies'] ? $now : null,
                'confirmed_by_user_id' => $user->id,
                'confirmed_at' => $now,
            ])->save();

            // #297 owner decision 2: once every purchased unit is accepted, the order is «مرتجع».
            $acceptedUnits = $acceptedItems->isNotEmpty();
            $totalPurchasedUnits = (int) $order->productCarts->sum('count');
            if ($totalPurchasedUnits > 0 && $existingAcceptances->count() + $acceptedItems->count() === $totalPurchasedUnits) {
                $order->forceFill(['status' => 'returned'])->save();
            }

            if ($actualPaidCents > 0) {
                TreasuryMovement::query()->create([
                    'store_id' => $store->id,
                    'movement_type' => 'customer_return_refund',
                    'source_type' => 'customer_return',
                    'source_id' => $visit->id,
                    'signed_amount' => '-'.$this->formatCents($actualPaidCents),
                    'recorded_by_user_id' => $user->id,
                    'posted_at' => $now,
                ]);
            }

            return $this->mapVisit($visit->fresh(['order', 'store', 'items']));
        });

        if ($acceptedUnits) {
            $this->statusAnnouncer->announce((int) $candidate->cart_id, 'CustomerReturnService.confirmVisit');
        }

        return $confirmed;
    }

    /**
     * The 3-day window (#297) closes new returns only. After it, the branch may still open the order
     * and receive, reject or inspect units it promised inside the window ("bring it later", ADR 0011);
     * a visit that touches any other unit is refused. Without units (the lookup), any open promise
     * on the order exempts it.
     *
     * @param  iterable<int, array<string, mixed>|CustomerReturnVisitItem>|null  $units
     */
    private function assertReturnWindowOpen(Cart $order, ?iterable $units = null): void
    {
        OrderReturnWindow::assertOpen($order, fn (): bool => $this->onlyPromisedUnits(
            $this->openPromiseKeys($order->productCarts->pluck('id')), $units
        ));
    }

    private function openPromiseKeys(Collection $lineIds): Collection
    {
        return CustomerReturnVisitItem::query()
            ->whereIn('product_cart_id', $lineIds)
            ->where('decision', 'promised')
            ->whereNull('promise_resolution')
            ->whereHas('visit', fn ($query) => $query->where('status', 'confirmed'))
            ->get(['product_cart_id', 'unit_ordinal'])
            ->map(fn (CustomerReturnVisitItem $item): string => $item->product_cart_id.':'.$item->unit_ordinal);
    }

    private function onlyPromisedUnits(Collection $promised, ?iterable $units): bool
    {
        $requested = collect($units ?? [])->map(fn ($unit): string => (int) data_get($unit, 'product_cart_id').':'.(int) data_get($unit, 'unit_ordinal'));

        return $units === null
            ? $promised->isNotEmpty()
            : $requested->isNotEmpty() && $requested->diff($promised)->isEmpty();
    }

    /**
     * @param  Collection<int, ProductCart>  $lines
     */
    private function ensureRefundableUnitPrices(Cart $order, $lines): void
    {
        $snapshots = $lines->map(fn (ProductCart $line): array => [
            'line' => $line,
            'snapshot' => $line->product_snapshot,
        ]);

        foreach ($snapshots as $entry) {
            if (! is_array($entry['snapshot']) || ! is_numeric($entry['snapshot']['price'] ?? null)) {
                throw ValidationException::withMessages([
                    'order_number' => 'This order does not have a complete saved purchase snapshot for returns.',
                ]);
            }
        }

        $hasSavedPrices = $snapshots->every(function (array $entry): bool {
            $unitPrices = $entry['snapshot']['refundable_unit_prices'] ?? null;

            if (! is_array($unitPrices) || count($unitPrices) !== (int) $entry['line']->count) {
                return false;
            }

            try {
                $grossUnitCents = $this->toCents($entry['snapshot']['price']);
                foreach ($unitPrices as $amount) {
                    $refundableCents = $this->toCents($amount);
                    if ($refundableCents < 0 || $refundableCents > $grossUnitCents) {
                        return false;
                    }
                }
            } catch (\InvalidArgumentException) {
                return false;
            }

            return true;
        });

        if ($hasSavedPrices) {
            try {
                $savedNetCents = $this->toCents($order->total_price_after_coupon);
                $allocatedCents = $snapshots->sum(fn (array $entry): int => array_sum(array_map(
                    fn (mixed $amount): int => $this->toCents($amount),
                    $entry['snapshot']['refundable_unit_prices'],
                )));
                $grossCents = $snapshots->sum(fn (array $entry): int => $this->toCents($entry['snapshot']['price']) * (int) $entry['line']->count);
            } catch (\InvalidArgumentException) {
                throw ValidationException::withMessages([
                    'order_number' => 'This order has invalid saved purchase amounts and cannot be refunded safely.',
                ]);
            }

            if ($savedNetCents < 0 || $savedNetCents > $grossCents || $allocatedCents !== $savedNetCents) {
                throw ValidationException::withMessages([
                    'order_number' => 'This order has inconsistent saved refundable unit values and requires review.',
                ]);
            }

            return;
        }

        if ($snapshots->contains(fn (array $entry): bool => array_key_exists('refundable_unit_prices', $entry['snapshot']))) {
            throw ValidationException::withMessages([
                'order_number' => 'This order has incomplete saved refundable unit values and requires review.',
            ]);
        }

        if ($order->total_price_after_coupon === null) {
            throw ValidationException::withMessages([
                'order_number' => 'This order does not have a trustworthy saved merchandise total for refunds.',
            ]);
        }

        $linesForAllocation = $snapshots->map(fn (array $entry): array => [
            'line_id' => (int) $entry['line']->id,
            'quantity' => (int) $entry['line']->count,
            'unit_price' => (string) $entry['snapshot']['price'],
        ])->all();

        try {
            $refundablePrices = $this->priceAllocator->allocate($linesForAllocation, (string) $order->total_price_after_coupon);
        } catch (\InvalidArgumentException) {
            throw ValidationException::withMessages([
                'order_number' => 'This order has inconsistent saved purchase amounts and cannot be refunded safely.',
            ]);
        }

        foreach ($snapshots as $entry) {
            /** @var ProductCart $line */
            $line = $entry['line'];
            $snapshot = $entry['snapshot'];
            $snapshot['refundable_unit_prices'] = $refundablePrices[$line->id] ?? [];
            $line->forceFill(['product_snapshot' => $snapshot])->save();
        }
    }

    /**
     * Lock an order by its persisted number, or by ApiPresenter's stable fallback
     * for legacy orders created before order numbers were saved.
     *
     * @param  array<int, string>|string  $relations
     */
    private function lockOrderByNumber(string $orderNumber, array|string $relations): ?Cart
    {
        $order = Cart::query()
            ->with($relations)
            ->where('order_number', $orderNumber)
            ->lockForUpdate()
            ->first();

        if ($order) {
            return $order;
        }

        if (! preg_match('/^ORD-\d{8}-(\d{4,})$/D', $orderNumber, $matches)) {
            return null;
        }

        $legacyOrder = Cart::query()
            ->with($relations)
            ->whereKey((int) $matches[1])
            ->lockForUpdate()
            ->first();

        if (! $legacyOrder || ApiPresenter::orderNumber($legacyOrder) !== $orderNumber) {
            return null;
        }

        // Saving the number is not an update of the order: it keeps the legacy return-window start.
        Cart::withoutTimestamps(fn () => $legacyOrder->forceFill(['order_number' => $orderNumber])->save());

        return $legacyOrder;
    }

    /** @return array<string, mixed> */
    private function mapLookupLine(ProductCart $line): array
    {
        $snapshot = $line->product_snapshot;
        $acceptedOrdinals = CustomerReturnUnitAcceptance::query()
            ->where('product_cart_id', $line->id)
            ->pluck('unit_ordinal')
            ->map(fn (int|string $ordinal): int => (int) $ordinal)
            ->all();
        $promisesByOrdinal = CustomerReturnVisitItem::query()
            ->where('product_cart_id', $line->id)
            ->where('decision', 'promised')
            ->whereHas('visit', fn ($query) => $query->where('status', 'confirmed'))
            ->whereNull('promise_resolution')
            ->orderBy('id')
            ->get(['id', 'unit_ordinal'])
            ->keyBy(fn (CustomerReturnVisitItem $item): int => (int) $item->unit_ordinal);

        $units = [];
        for ($ordinal = 1; $ordinal <= (int) $line->count; $ordinal++) {
            $units[] = [
                'unit_ordinal' => $ordinal,
                'gross_unit_amount' => (float) $snapshot['price'],
                'refundable_amount' => (float) $snapshot['refundable_unit_prices'][$ordinal - 1],
                'available_for_return' => ! in_array($ordinal, $acceptedOrdinals, true)
                    && ! $promisesByOrdinal->has($ordinal),
                /** @var int|null */
                'open_promise_item_id' => $promisesByOrdinal->get($ordinal)?->id,
            ];
        }

        return [
            'product_cart_id' => (int) $line->id,
            'quantity' => (int) $line->count,
            'snapshot' => [
                /** @var int */
                'product_id' => $snapshot['product_id'] ?? $snapshot['id'] ?? $line->product_id,
                /** @var string|null */
                'code' => $snapshot['code'] ?? null,
                /** @var string|null */
                'name' => $snapshot['name'] ?? null,
                /** @var string|null */
                'image' => $snapshot['image'] ?? null,
                'price' => (float) $snapshot['price'],
                /** @var array{id: int, name: string}|string|null */
                'category' => $snapshot['category'] ?? null,
                /** @var array{id: int, name: string}|null */
                'store' => $snapshot['store'] ?? null,
                /** @var string|null */
                'specifications' => $snapshot['specifications'] ?? null,
            ],
            'units' => $units,
        ];
    }

    /** @param  Collection<int, CustomerReturnVisitItem>  $accepted */
    private function pieceRefundTotal(Collection $accepted): int
    {
        return $accepted->sum(fn (CustomerReturnVisitItem $item): int => $this->toCents($item->refund_amount ?? $item->refundable_amount));
    }

    private function toCents(mixed $amount): int
    {
        if (! is_string($amount) && ! is_int($amount) && ! is_float($amount)) {
            throw new \InvalidArgumentException('Return amounts must be numeric values.');
        }

        $value = trim((string) $amount);
        if (! preg_match('/^(-?)(\d+)(?:\.(\d{1,2}))?$/', $value, $matches)) {
            throw new \InvalidArgumentException('Return amounts must use at most two decimal places.');
        }

        $whole = (int) $matches[2];
        if ($whole > intdiv(PHP_INT_MAX - 99, 100)) {
            throw new \InvalidArgumentException('Return amount exceeds the supported range.');
        }

        $cents = $whole * 100 + (int) str_pad($matches[3] ?? '', 2, '0');

        return ($matches[1] ?? '') === '-' ? -$cents : $cents;
    }

    private function formatCents(int $cents): string
    {
        $whole = intdiv(abs($cents), 100);
        $fraction = str_pad((string) (abs($cents) % 100), 2, '0', STR_PAD_LEFT);

        return ($cents < 0 ? '-' : '').$whole.'.'.$fraction;
    }

    /** @return array{qualifies: bool, due: float, by_reason: array<string, float>} */
    private function shippingRefund(Cart $order, Collection $prior, Collection $accepted): array
    {
        $eligible = $accepted->isNotEmpty()
            && ApiPresenter::normalizePaymentMethod($order->payment_method) === 'cash_on_delivery'
            && $prior->count() + $accepted->count() === (int) $order->productCarts->sum('count')
            && $prior->every(fn ($unit) => in_array($unit->visitItem?->reason, self::SHIPPING_REFUND_REASONS, true))
            && ! CustomerReturnVisit::query()->where('cart_id', $order->id)->whereNotNull('shipping_claimed_at')->exists();

        // A fee accepted at checkout still takes precedence on an order dispatched later.
        $amount = (float) ($order->shipping?->shipping_fee ?? $order->shipping?->agreed_shipping_price ?? 0);
        $byReason = $eligible ? array_fill_keys(self::SHIPPING_REFUND_REASONS, $amount) : [];
        $qualifies = $eligible && $accepted->every(fn ($item) => isset($byReason[$item->reason]));

        return ['qualifies' => $qualifies, 'due' => $qualifies ? $amount : 0.0, 'by_reason' => $byReason];
    }

    /** @return array<string, mixed> */
    private function mapVisit(CustomerReturnVisit $visit): array
    {
        $visit->loadMissing(['order.productCarts', 'order.shipping', 'items']);
        $due = (float) $visit->due_amount;
        $merchandiseDue = (float) $visit->merchandise_due_amount;
        $shippingDue = (float) $visit->shipping_due_amount;
        $previewValid = true;
        $priorKeys = [];
        $shippingRefundByReason = [];
        if ($visit->status === 'draft') {
            $accepted = $visit->items->whereIn('decision', ['accepted_sellable', 'accepted_damaged']);
            $prior = CustomerReturnUnitAcceptance::query()->whereIn('product_cart_id', $visit->order->productCarts->modelKeys())->with('visitItem')->get();
            $priorKeys = $prior->map(fn ($item) => $item->product_cart_id.':'.$item->unit_ordinal)->sort()->values()->all();
            $previewValid = ! $accepted->contains(fn ($item) => in_array($item->product_cart_id.':'.$item->unit_ordinal, $priorKeys, true));
            $merchandise = $accepted->sum(fn ($item) => $this->toCents($item->refundable_amount));
            $refund = $previewValid ? $this->shippingRefund($visit->order, $prior, $accepted) : null;
            $shippingRefundByReason = $refund['by_reason'] ?? [];
            $shippingDue = $refund['due'] ?? 0;
            $merchandiseDue = $merchandise / 100;
            $due = ($merchandise + $this->toCents($shippingDue)) / 100;
        }

        $result = [
            'id' => (int) $visit->id,
            'status' => $visit->status,
            'order_id' => (int) $visit->cart_id,
            'order_number' => $visit->order?->order_number,
            'store' => [
                'id' => (int) $visit->store_id,
                'name' => $visit->store?->name,
            ],
            'return_request' => $visit->returnRequest ? [
                'id' => (int) $visit->returnRequest->id,
                'reference_code' => $visit->returnRequest->reference_code,
            ] : null,
            'merchandise_due_amount' => $merchandiseDue,
            /** @var float */
            'shipping_due_amount' => $shippingDue,
            /** @var array{store_error?: float, arrival_damage?: float} */
            'shipping_refund_by_reason' => (object) $shippingRefundByReason,
            'due_amount' => $due,
            'preview_valid' => $previewValid,
            'actual_paid' => $visit->actual_paid === null ? null : (float) $visit->actual_paid,
            'created_at' => $visit->created_at?->toISOString(),
            'confirmed_at' => $visit->confirmed_at?->toISOString(),
            'items' => $visit->items->map(fn (CustomerReturnVisitItem $item): array => [
                'id' => (int) $item->id,
                'product_cart_id' => (int) $item->product_cart_id,
                'unit_ordinal' => (int) $item->unit_ordinal,
                'return_request_item_id' => $item->customer_return_request_item_id === null ? null : (int) $item->customer_return_request_item_id,
                'fulfills_visit_item_id' => $item->fulfills_visit_item_id === null ? null : (int) $item->fulfills_visit_item_id,
                'snapshot' => [
                    /** @var string|null */
                    'name' => $item->product_snapshot['name'] ?? null,
                    /** @var string|null */
                    'image' => $item->product_snapshot['image'] ?? null,
                    /** @var string|null */
                    'code' => $item->product_snapshot['code'] ?? null,
                    'price' => isset($item->product_snapshot['price']) ? (float) $item->product_snapshot['price'] : null,
                ],
                'gross_unit_amount' => (float) $item->gross_unit_amount,
                'refundable_amount' => (float) $item->refundable_amount,
                'refund_amount' => $item->refund_amount === null ? null : (float) $item->refund_amount,
                'decision' => $item->decision,
                'reason' => $item->reason,
                'note' => $item->note,
                'promise_resolution' => $item->promise_resolution,
                'promise_resolution_note' => $item->promise_resolution_note,
            ])->values()->all(),
        ];

        $result['preview_fingerprint'] = $visit->status === 'draft'
            ? hash('sha256', json_encode([$result['due_amount'], $result['items'], $priorKeys], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE))
            : null;

        return $result;
    }

    private function assertReviewedDraft(CustomerReturnVisit $visit, array $data): void
    {
        if (isset($data['preview_fingerprint'])) {
            $current = $this->mapVisit($visit->fresh(['order', 'store', 'returnRequest', 'items']));
            if (! hash_equals($current['preview_fingerprint'], $data['preview_fingerprint'])) {
                throw new HttpException(409, 'The return invoice changed. Review it again before continuing.');
            }
        }
    }

    /** @return array<string, mixed>|null */
    private function mapBranchRequest(?CustomerReturnRequest $request): ?array
    {
        if (! $request) {
            return null;
        }

        return [
            'id' => (int) $request->id,
            'reference_code' => $request->reference_code,
            'status' => $request->status,
            'items' => $request->items->map(fn (CustomerReturnRequestItem $item): array => [
                'id' => (int) $item->id,
                'product_cart_id' => (int) $item->product_cart_id,
                'unit_ordinal' => (int) $item->unit_ordinal,
                'reason' => $item->reason,
                'note' => $item->note,
                'status' => $item->status,
            ])->values()->all(),
        ];
    }
}
