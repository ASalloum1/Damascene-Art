<?php

namespace App\Services\online;

use App\Http\Resources\Orders\AllocationMessageResource;
use App\Http\Resources\Orders\FulfillmentTaskResource;
use App\Http\Resources\Orders\OnlineOrderResource;
use App\Http\Resources\Orders\OnlineOrderRowResource;
use App\Http\Resources\Orders\OrderAllocationResource;
use App\Mail\OrderCancelledMail;
use App\Mail\StoreRatingMail;
use App\Models\Cart;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\customers\OrderStockAllocator;
use App\Services\inventory\StockTransferService;
use App\Services\messaging\FulfillmentMessageService;
use App\Services\shared\NotificationService;
use App\Support\ApiPresenter;
use App\Support\OrderJourney;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class OnlineOrderFulfillmentService
{
    private const ROW_RELATIONS = [
        'customer.user', 'shipping', 'productCarts.product', 'productCarts.allocations.store', 'productCarts.allocations.missingTransfer', 'refusal.destinationStore',
    ];

    /** What an opened order shows beside its row. */
    private const OPENED_RELATIONS = [
        'productCarts.returnAcceptances', 'productCarts.allocations.messages', 'productCarts.allocations.replacedBy.store',
        'productCarts.allocations.replacementFor.store', 'deliveredBy', 'refusal.refusedBy', 'refusal.receivedBy', 'refusal.units',
    ];

    private const PAST_PREPARATION = ['cancelled', 'shipped', 'completed', 'returned', 'refused'];

    public function __construct(
        private readonly OrderStockAllocator $stockAllocator,
        private readonly FulfillmentMessageService $fulfillmentMessages,
        private readonly NotificationService $notifications,
        private readonly OrderPieces $pieces,
        private readonly StockTransferService $transfers,
        private readonly OrderRefusalService $refusals,
    ) {}

    /**
     * The rows of the list. `onlineOrder()` reads the whole of one.
     *
     * @return list<array<string, mixed>>
     *
     * @scramble-return list<OnlineOrderRowResource>
     */
    public function onlineOrders(): array
    {
        $orders = $this->onlineOrderQuery(self::ROW_RELATIONS)->get();
        $noDefectRefusals = NoDefectRefusalCounts::forCustomers($orders->pluck('customer_id'));
        $alternatives = $this->alternativesIn($orders);

        return $orders
            ->map(fn (Cart $cart): array => OnlineOrderRowResource::make($cart, $alternatives, $noDefectRefusals)->resolve())
            ->values()
            ->all();
    }

    /** @return array<string, mixed> */
    public function onlineOrder(int $orderId): array
    {
        $cart = $this->findOnlineOrder($orderId);

        return $this->present($cart) + ['journey' => OrderJourney::of($cart)];
    }

    /** @return list<array<string, mixed>> */
    public function sourceTasks(Store $source): array
    {
        $destination = $this->onlineStore();

        return OrderItemAllocation::query()
            ->where('store_id', $source->id)
            ->where('fulfillment_status', '!=', 'replaced')
            ->whereHas('productCart.cart', fn ($query) => $query
                ->whereNotNull('status')
                ->where('status', '!=', 'in-progres'))
            ->with(['store', 'productCart.product', 'productCart.cart', 'messages', 'missingTransfer'])
            ->oldest('id')
            ->get()
            ->map(fn (OrderItemAllocation $allocation): array => FulfillmentTaskResource::make($allocation, $destination)->resolve())
            ->values()
            ->all();
    }

    /** @return array<string, mixed> */
    public function handoff(Store $source, int $allocationId, User $actor): array
    {
        $changedOrderId = 0;
        $result = DB::transaction(function () use ($source, $allocationId, $actor, &$changedOrderId): array {
            [$cart, $allocation] = $this->lockSourceAllocation($source, $allocationId);
            $changedOrderId = (int) $cart->id;
            $status = $allocation->fulfillment_status;

            if ($status === 'in_transit') {
                return FulfillmentTaskResource::make($allocation, $this->onlineStore())->resolve();
            }
            $this->assertBeforeShipment($cart);
            if ($status !== 'reserved') {
                throw new HttpException(409, 'هذه الحصة لم تعد جاهزة للتسليم.');
            }

            $allocation->forceFill([
                'fulfillment_status' => 'in_transit',
                'handed_off_by_user_id' => $actor->id,
                'handed_off_at' => now(),
            ])->save();
            $this->pieces->recordEvent($allocation, $actor, 'handed_off');

            return FulfillmentTaskResource::make($allocation->fresh(['store', 'productCart.product', 'productCart.cart', 'messages']), $this->onlineStore())->resolve();
        }, attempts: 3);

        $this->pieces->announceStatus($changedOrderId);

        return $result;
    }

    /**
     * «تراجع عن التسليم»: the pieces are still at the place, until the online store says that it has them (ADR 0064). When
     * the order was cancelled meanwhile nobody waits for them, so they go back into the place's own stock.
     *
     * @return array<string, mixed>
     */
    public function undoHandoff(Store $source, int $allocationId, User $actor): array
    {
        $changedOrderId = 0;
        $result = DB::transaction(function () use ($source, $allocationId, $actor, &$changedOrderId): array {
            [$cart, $allocation] = $this->lockSourceAllocation($source, $allocationId);
            $changedOrderId = (int) $cart->id;
            if (in_array($allocation->fulfillment_status, ['reserved', 'cancelled_at_source'], true)) {
                return FulfillmentTaskResource::make($allocation, $this->onlineStore())->resolve();
            }
            if ($allocation->fulfillment_status !== 'in_transit') {
                if (! $allocation->handed_off_at) {
                    throw new HttpException(409, 'These pieces were not handed over.');
                }
                $this->refuse('handover.already_received', 'The online store has received these pieces already.');
            }

            $this->pieces->recordEvent($allocation, $actor, 'handoff_undone');
            $allocation->forceFill(['fulfillment_status' => 'reserved', 'handed_off_by_user_id' => null, 'handed_off_at' => null])->save();
            if (ApiPresenter::normalizeOrderStatus($cart->status) === 'cancelled') {
                $this->cancelReservedAllocation($allocation, $this->onlineStore());
            }

            return FulfillmentTaskResource::make($allocation->fresh(['store', 'productCart.product', 'productCart.cart', 'messages']), $this->onlineStore())->resolve();
        }, attempts: 3);

        $this->pieces->announceStatus($changedOrderId);

        return $result;
    }

    /**
     * «تبليغ نقص»: with a number, the good pieces stay to be prepared and only the missing ones wait for another source.
     * What became of them is followed up as the shortage of a transfer (#71). A product without places in the books, or
     * without its card, has nowhere to hold them.
     *
     * @param  ?int  $quantity  how many are missing; all of them when it is left out
     * @param  ?string  $key  the press; the same one again changes nothing
     * @param  ?int  $outOf  how many the page showed: two people who miss the same piece report it once
     * @return array<string, mixed>
     */
    public function reportShortage(Store $source, int $allocationId, User $actor, ?string $note, ?int $quantity = null, ?string $key = null, ?int $outOf = null): array
    {
        $changedOrderId = 0;
        $result = DB::transaction(function () use ($source, $allocationId, $actor, $note, $quantity, $key, $outOf, &$changedOrderId): array {
            [$cart, $allocation] = $this->lockSourceAllocation($source, $allocationId);
            $changedOrderId = (int) $cart->id;
            if ($allocation->fulfillment_status === 'shortage' || $this->isRepeated($allocation, $key)) {
                return FulfillmentTaskResource::make($allocation, $this->onlineStore())->resolve();
            }
            $this->assertBeforeShipment($cart);
            if ($allocation->fulfillment_status !== 'reserved') {
                throw new HttpException(409, 'لا يمكن الإبلاغ عن نقص بعد تسليم الحصة للنقل.');
            }

            if ($outOf !== null && $outOf !== $allocation->quantity) {
                $this->refuse('handover.already_reported', 'Someone else has reported some of these pieces missing.');
            }
            $this->assertWithin($allocation, $quantity);
            $missing = $this->pieces->splitOff($allocation, $quantity ?? $allocation->quantity);
            $missing->forceFill([
                'fulfillment_status' => 'shortage',
                'shortage_reported_by_user_id' => $actor->id,
                'shortage_reported_at' => now(),
                'shortage_note' => $note,
            ])->save();
            $this->pieces->recordEvent($allocation, $actor, 'shortage', $missing->quantity, $key);
            if ($missing->stock_type === 'location' && $missing->productCart->product) {
                $this->transfers->followUpAtItsPlace($missing, $actor);
            }
            $this->notifications->notifyOrderShortage($missing);

            return FulfillmentTaskResource::make($allocation->fresh(['store', 'productCart.product', 'productCart.cart', 'messages']), $this->onlineStore())->resolve();
        }, attempts: 3);

        $this->pieces->announceStatus($changedOrderId);

        return $result;
    }

    /**
     * «تأكيد الاستلام»: what was counted is here. What is missing gets a row of its own, waits for a source like every
     * shortage, and is looked for as the shortage of a transfer (#71) while the product still has its card.
     *
     * @param  ?int  $quantity  how many were counted; all of them when it is left out
     * @return array<string, mixed>
     */
    public function receive(int $orderId, int $allocationId, User $actor, ?int $quantity = null): array
    {
        $result = DB::transaction(function () use ($orderId, $allocationId, $actor, $quantity): array {
            $cart = $this->findOnlineOrder($orderId, lock: true);
            $allocation = $this->lockOnlineAllocation($cart, $allocationId);
            $status = $allocation->fulfillment_status;

            if (in_array($status, ['received', 'cancelled_received'], true)) {
                if ($quantity !== null && $quantity !== $allocation->quantity) {
                    $this->refuse('handover.already_counted', 'Someone else has confirmed another count of these pieces.');
                }

                return $this->presentPieces($allocation);
            }
            if (in_array($status, ['reserved', 'cancelled_at_source'], true)) {
                $this->refuse('handover.taken_back', 'The place took its hand-over back. The pieces are still there.');
            }
            if ($status !== 'in_transit') {
                throw new HttpException(409, 'لا يمكن تأكيد استلام هذه الحصة في حالتها الحالية.');
            }

            $cancelled = ApiPresenter::normalizeOrderStatus($cart->status) === 'cancelled';
            if (! $cancelled) {
                $this->assertBeforeShipment($cart);
            }
            $this->assertWithin($allocation, $quantity);
            $missing = $quantity === null || $quantity === $allocation->quantity
                ? null
                : $this->pieces->splitOff($allocation, $allocation->quantity - $quantity);

            $allocation->forceFill([
                'fulfillment_status' => $cancelled ? 'cancelled_received' : 'received',
                'received_by_user_id' => $actor->id,
                'received_at' => now(),
            ])->save();
            $this->pieces->recordEvent($allocation, $actor, 'received');
            if ($cancelled) {
                $this->incrementOnlineBalance($allocation);
            } elseif (ApiPresenter::normalizeOrderStatus($cart->status) === 'new') {
                $cart->update(['status' => 'processing', 'processing_at' => $allocation->received_at]);
            }

            if ($missing) {
                $missing->forceFill([
                    'fulfillment_status' => $cancelled ? 'cancelled_shortage' : 'shortage',
                    'shortage_reported_by_user_id' => $actor->id,
                    'shortage_reported_at' => now(),
                ])->save();
                $this->pieces->recordEvent($missing, $actor, 'missing');
                if ($missing->productCart->product) {
                    $this->transfers->followUpMissing($missing, $allocation->quantity, $actor);
                }
            }

            return $this->presentPieces($allocation->fresh(['store', 'messages', 'replacedBy.store']));
        }, attempts: 3);

        $this->pieces->announceStatus($orderId);

        return $result;
    }

    /** @return array<string, mixed> */
    public function replaceShortage(int $orderId, int $allocationId, int $sourceStoreId, User $actor): array
    {
        $replacement = null;
        $result = DB::transaction(function () use ($orderId, $allocationId, $sourceStoreId, $actor, &$replacement): array {
            $cart = $this->findOnlineOrder($orderId, lock: true);
            $allocation = $this->lockOnlineAllocation($cart, $allocationId);
            $this->assertBeforeShipment($cart);
            if ($allocation->fulfillment_status !== 'shortage') {
                throw new HttpException(409, 'لا يمكن استبدال حصة لم يُبلّغ عن نقصها.');
            }

            $alternative = collect($this->stockAllocator->suggestedAlternativeSources($allocation))
                ->firstWhere('store_id', $sourceStoreId);
            if (! $alternative) {
                throw ValidationException::withMessages([
                    'source_store_id' => 'الكمية غير متاحة في المصدر المختار أو لم يُفعّل للأونلاين.',
                ]);
            }

            $productCart = $allocation->productCart;
            $quantity = (int) $allocation->quantity;
            $balance = StoreStockBalance::query()
                ->where('product_id', $productCart->product_id)
                ->where('store_id', $sourceStoreId)
                ->lockForUpdate()
                ->first();
            if (! $balance || $balance->availableQuantity() < $quantity) {
                throw new HttpException(409, 'تغيّر الرصيد المتاح قبل اعتماد المصدر البديل. راجع الرصيد ثم حاول مرة أخرى.');
            }

            $deducted = StoreStockBalance::query()
                ->whereKey($balance->id)
                ->whereRaw('quantity - reserved_quantity >= ?', [$quantity])
                ->decrement('quantity', $quantity, ['updated_at' => now()]);
            if ($deducted !== 1) {
                throw new HttpException(409, 'تغيّر الرصيد المتاح قبل اعتماد المصدر البديل. راجع الرصيد ثم حاول مرة أخرى.');
            }

            if ($alternative['store_id'] !== $this->onlineStore()->id) {
                $this->consumeWarehouseAllowance($productCart->product_id, $sourceStoreId, $quantity);
            }

            $replacement = OrderItemAllocation::query()->create([
                'product_cart_id' => $productCart->id,
                'store_id' => $sourceStoreId,
                'quantity' => $quantity,
                'stock_type' => $alternative['stock_type'],
                'fulfillment_status' => $sourceStoreId === $this->onlineStore()->id ? 'received' : 'reserved',
                'replacement_for_allocation_id' => $allocation->id,
                'replaced_by_user_id' => $actor->id,
            ]);

            $allocation->forceFill([
                'fulfillment_status' => 'replaced',
                'replaced_by_user_id' => $actor->id,
                'replaced_by_allocation_id' => $replacement->id,
                'replaced_at' => now(),
            ])->save();

            return $this->presentPieces($replacement->load(['store', 'messages', 'replacedBy.store']));
        }, attempts: 3);

        // The replacement is a task assigned to its source after checkout (16.15).
        $this->notifications->notifyFulfillmentAssigned($replacement);
        $this->pieces->announceStatus($orderId);

        return $result;
    }

    /** @return array<string, mixed> */
    public function cancelOrder(int $orderId, User $actor): array
    {
        $result = DB::transaction(function () use ($orderId, $actor): array {
            $cart = $this->findOnlineOrder($orderId, lock: true);
            $status = ApiPresenter::normalizeOrderStatus($cart->status);
            if ($status === 'cancelled') {
                return $this->present($this->findOnlineOrder($orderId));
            }
            if (in_array($status, ['shipped', 'completed', 'returned', 'refused'], true)) {
                throw new HttpException(409, 'لا يمكن إلغاء الطلب بعد تسليمه للشحن.');
            }

            $onlineStore = $this->onlineStore();
            $allocations = OrderItemAllocation::query()
                ->whereHas('productCart', fn ($query) => $query->where('cart_id', $cart->id))
                ->with(['store', 'productCart.product'])
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            foreach ($allocations as $allocation) {
                match ($allocation->fulfillment_status) {
                    'reserved' => $this->cancelReservedAllocation($allocation, $onlineStore),
                    'received' => $this->cancelReceivedAllocation($allocation),
                    'shortage' => $allocation->forceFill(['fulfillment_status' => 'cancelled_shortage'])->save(),
                    'in_transit', 'replaced', 'cancelled_at_source', 'cancelled_received', 'cancelled_shortage' => null,
                    default => throw new HttpException(409, 'تعذّر إلغاء الطلب بسبب حالة حصة غير معروفة.'),
                };
            }

            $cart->forceFill([
                'status' => 'cancelled',
                'cancelled_by_user_id' => $actor->id,
                'cancelled_at' => now(),
            ])->save();
            Mail::send(new OrderCancelledMail($cart));

            return $this->present($this->findOnlineOrder($orderId));
        }, attempts: 3);

        $this->pieces->announceStatus($orderId);

        return $result;
    }

    /** @return array<string, mixed> */
    public function shipOrder(int $orderId, User $actor, float $agreedShippingPrice): array
    {
        return DB::transaction(function () use ($orderId, $actor, $agreedShippingPrice): array {
            $cart = $this->findOnlineOrder($orderId, lock: true);
            $status = ApiPresenter::normalizeOrderStatus($cart->status);
            if ($status === 'shipped') {
                return ['order' => $this->present($cart), 'parcel_count' => 1];
            }
            $this->assertBeforeShipment($cart);

            $allocations = OrderItemAllocation::query()
                ->whereHas('productCart', fn ($query) => $query->where('cart_id', $cart->id))
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            if ($allocations->contains(fn (OrderItemAllocation $allocation): bool => ! in_array($allocation->fulfillment_status, ['received', 'replaced'], true))) {
                throw new HttpException(409, 'لا يمكن شحن الطلب قبل استلام جميع الحصص والتحقق منها.');
            }

            $shipping = Shipping::query()->where('cart_id', $cart->id)->lockForUpdate()->first();
            if (! $shipping) {
                throw new HttpException(409, 'لا توجد بيانات شحن محفوظة لهذا الطلب.');
            }

            $shipping->update(['agreed_shipping_price' => $agreedShippingPrice]);
            $cart->forceFill([
                'status' => 'shipped',
                'shipped_by_user_id' => $actor->id,
                'shipped_at' => now(),
            ])->save();
            $this->pieces->announceStatus($orderId);

            return ['order' => $this->present($this->findOnlineOrder($orderId)), 'parcel_count' => 1];
        }, attempts: 3);
    }

    /** @return array<string, mixed> */
    public function deliverOrder(int $orderId, User $actor): array
    {
        $result = DB::transaction(function () use ($orderId, $actor): array {
            $this->markDelivered($this->findOnlineOrder($orderId, lock: true), $actor);

            return $this->present($this->findOnlineOrder($orderId));
        }, attempts: 3);

        $this->pieces->announceStatus($orderId);

        return $result;
    }

    /**
     * «تم التسليم» on an online order, for the online manager and the Admin alike (#297): only a
     * shipped parcel, and only once, records who delivered it and when. The caller holds the cart
     * row locked inside its transaction and announces the change after commit.
     */
    public function markDelivered(Cart $lockedCart, ?User $actor): void
    {
        if (ApiPresenter::normalizeOrderStatus($lockedCart->status) !== 'shipped' || ! $lockedCart->shipped_at) {
            throw new HttpException(409, 'يُسجَّل التسليم لطلب مشحون فقط.');
        }

        $firstDelivery = $lockedCart->completed_at === null;
        $lockedCart->forceFill([
            'status' => 'completed',
            'completed_at' => now(),
            'delivered_by_user_id' => $actor?->id,
        ])->save();
        if ($firstDelivery) {
            Mail::send(new StoreRatingMail($lockedCart));
        }
    }

    private function isRepeated(OrderItemAllocation $allocation, ?string $key): bool
    {
        return $key !== null && $allocation->events()->where('idempotency_key', $key)->exists();
    }

    private function assertWithin(OrderItemAllocation $allocation, ?int $quantity): void
    {
        if ($quantity > $allocation->quantity) {
            throw ValidationException::withMessages(['quantity' => 'The number exceeds the pieces of this task.']);
        }
    }

    /** A press that came too late. The page says why in its own words, by `error_code` (frontend/shared/handoverErrors.mjs). */
    private function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(response()->json(['message' => $message, 'error_code' => $code], 409));
    }

    /** @return array<string, mixed> */
    public function sourceMessage(Store $source, int $allocationId, User $actor, string $body): array
    {
        $allocation = OrderItemAllocation::query()
            ->with('productCart')
            ->whereKey($allocationId)
            ->where('store_id', $source->id)
            ->firstOrFail();

        return $this->saveMessage($allocation, $actor, $body);
    }

    /** @return array<string, mixed> */
    public function onlineMessage(int $orderId, int $allocationId, User $actor, string $body): array
    {
        $cart = $this->findOnlineOrder($orderId);
        $allocation = $this->allocationForOrder($cart, $allocationId);

        return $this->saveMessage($allocation, $actor, $body);
    }

    private function saveMessage(OrderItemAllocation $allocation, User $actor, string $body): array
    {
        $name = trim($actor->first_name.' '.$actor->last_name) ?: 'مدير المتجر';
        $message = OrderFulfillmentMessage::query()->create([
            'order_item_allocation_id' => $allocation->id,
            'actor_user_id' => $actor->id,
            'actor_name' => $name,
            'body' => trim($body),
        ]);
        $this->fulfillmentMessages->announce((int) $allocation->id, (int) $message->id);

        return AllocationMessageResource::make($message)->resolve();
    }

    /** @param  list<string>  $relations */
    private function onlineOrderQuery(array $relations): Builder
    {
        return Cart::query()
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->whereHas('productCarts.allocations')
            ->with($relations)
            ->orderByRaw('COALESCE(placed_at, created_at) DESC')
            ->latest('id');
    }

    private function findOnlineOrder(int $orderId, bool $lock = false): Cart
    {
        $query = $this->onlineOrderQuery([...self::ROW_RELATIONS, ...self::OPENED_RELATIONS])->whereKey($orderId);
        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->firstOrFail();
    }

    private function lockSourceAllocation(Store $source, int $allocationId): array
    {
        $candidate = OrderItemAllocation::query()
            ->with('productCart')
            ->whereKey($allocationId)
            ->where('store_id', $source->id)
            ->first();
        if (! $candidate) {
            throw new HttpException(404, 'Order fulfillment task not found.');
        }
        $cart = Cart::query()->whereKey($candidate->productCart->cart_id)->lockForUpdate()->firstOrFail();
        $allocation = OrderItemAllocation::query()
            ->whereKey($allocationId)
            ->where('store_id', $source->id)
            ->with(['store', 'productCart.product', 'productCart.cart', 'messages'])
            ->lockForUpdate()
            ->first();
        if (! $allocation) {
            throw new HttpException(404, 'Order fulfillment task not found.');
        }

        return [$cart, $allocation];
    }

    private function lockOnlineAllocation(Cart $cart, int $allocationId): OrderItemAllocation
    {
        return OrderItemAllocation::query()
            ->whereKey($allocationId)
            ->whereHas('productCart', fn ($query) => $query->where('cart_id', $cart->id))
            ->with(['store', 'productCart.product', 'productCart.cart', 'messages', 'replacedBy.store'])
            ->lockForUpdate()
            ->firstOrFail();
    }

    private function allocationForOrder(Cart $cart, int $allocationId): OrderItemAllocation
    {
        return OrderItemAllocation::query()
            ->whereKey($allocationId)
            ->whereHas('productCart', fn ($query) => $query->where('cart_id', $cart->id))
            ->with(['store', 'productCart.product', 'productCart.cart', 'messages'])
            ->firstOrFail();
    }

    private function assertBeforeShipment(Cart $cart): void
    {
        if (self::isPastPreparation($cart)) {
            throw new HttpException(409, 'لم يعد هذا الطلب قابلاً للتجهيز.');
        }
    }

    /** Cancelled, shipped or final: the order can no longer be prepared, cancelled or shipped. */
    public static function isPastPreparation(Cart $cart): bool
    {
        return in_array(ApiPresenter::normalizeOrderStatus($cart->status), self::PAST_PREPARATION, true);
    }

    private function cancelReservedAllocation(OrderItemAllocation $allocation, Store $onlineStore): void
    {
        $atOnlineStore = (int) $allocation->store_id === (int) $onlineStore->id;

        // Legacy units go back to products.amount, also at the online store where
        // every legacy sale now lands: a new balance row would turn the product
        // location-managed (ADR 0043).
        if ($allocation->stock_type === 'legacy') {
            $product = $allocation->productCart->product;
            if ($product) {
                $this->restoreLegacyUnits($product, (int) $allocation->store_id, (int) $allocation->quantity);
            }
            $allocation->forceFill(['fulfillment_status' => $atOnlineStore ? 'cancelled_received' : 'cancelled_at_source'])->save();

            return;
        }

        if ($atOnlineStore) {
            $this->incrementOnlineBalance($allocation);
            $allocation->forceFill(['fulfillment_status' => 'cancelled_received'])->save();

            return;
        }

        $productCart = $allocation->productCart;
        $this->incrementStoreBalance((int) $productCart->product_id, (int) $allocation->store_id, (int) $allocation->quantity);
        $this->pieces->restoreWarehouseAllowance($productCart->product_id, (int) $allocation->store_id, (int) $allocation->quantity);
        $allocation->forceFill(['fulfillment_status' => 'cancelled_at_source'])->save();
    }

    private function cancelReceivedAllocation(OrderItemAllocation $allocation): void
    {
        if ($allocation->stock_type === 'legacy') {
            $product = $allocation->productCart->product;
            if (! $product) {
                throw new HttpException(409, 'تعذّر إعادة المنتج إلى الرصيد لأن بطاقة المنتج لم تعد متاحة.');
            }
            $this->restoreLegacyUnits($product, (int) $this->onlineStore()->id, (int) $allocation->quantity);
        } else {
            $this->incrementOnlineBalance($allocation);
        }
        $allocation->forceFill(['fulfillment_status' => 'cancelled_received'])->save();
    }

    /**
     * A legacy sale returns to products.amount while the product still has no
     * balance rows. A sale placed before the #321 migration moved that amount into
     * a branch row returns to the row at its allocation's store instead (ADR 0043).
     */
    private function restoreLegacyUnits(Product $product, int $storeId, int $quantity): void
    {
        if (StoreStockBalance::query()->where('product_id', $product->id)->exists()) {
            $this->incrementStoreBalance($product->id, $storeId, $quantity);

            return;
        }

        $product->increment('amount', $quantity);
        Product::query()->whereKey($product->id)->where('status', 'out_of_stock')->update(['status' => 'active']);
    }

    private function incrementOnlineBalance(OrderItemAllocation $allocation): void
    {
        $productId = $allocation->productCart->product_id;
        if (! $productId) {
            throw new HttpException(409, 'تعذّر إعادة المنتج إلى الرصيد لأن بطاقة المنتج لم تعد متاحة.');
        }

        $this->incrementStoreBalance((int) $productId, (int) $this->onlineStore()->id, (int) $allocation->quantity);
    }

    private function incrementStoreBalance(int $productId, int $storeId, int $quantity): void
    {
        $balance = StoreStockBalance::query()->firstOrCreate(
            ['product_id' => $productId, 'store_id' => $storeId],
            ['quantity' => 0],
        );
        $balance->increment('quantity', $quantity);
    }

    private function consumeWarehouseAllowance(?int $productId, int $storeId, int $quantity): void
    {
        if (! $productId || Store::query()->whereKey($storeId)->value('system_key') !== 'central-warehouse') {
            return;
        }

        $affected = OnlineWarehouseAllowance::query()
            ->where('product_id', $productId)
            ->whereRaw('consumed_quantity + ? <= granted_quantity', [$quantity])
            ->increment('consumed_quantity', $quantity, ['updated_at' => now()]);
        if ($affected !== 1) {
            throw new HttpException(409, 'لم تعد منحة المستودع تكفي للمصدر البديل.');
        }
    }

    /** @return array<string, mixed> */
    private function present(Cart $cart): array
    {
        return OnlineOrderResource::make($cart, $this->onlineStore(), $this->refusals->destinations(), $this->alternativesIn(new Collection([$cart])))->resolve();
    }

    /** @return array<string, mixed> */
    private function presentPieces(OrderItemAllocation $allocation): array
    {
        $alternatives = $allocation->fulfillment_status === 'shortage' ? $this->stockAllocator->suggestedAlternativeSources($allocation) : [];

        return OrderAllocationResource::make($allocation, $this->onlineStore(), $alternatives)->resolve();
    }

    /**
     * The other places that could send the pieces that these orders wait for, by the piece's id.
     *
     * @param  Collection<int, Cart>  $orders
     * @return array<int, list<array{store_id: int, name: string, kind: string, available_quantity: int, stock_type: string}>>
     */
    private function alternativesIn(Collection $orders): array
    {
        $missing = $orders->flatMap->productCarts->flatMap->allocations->where('fulfillment_status', 'shortage');

        return $this->stockAllocator->alternativesFor(new Collection($missing->values()->all()));
    }

    private function onlineStore(): Store
    {
        return Store::query()->where('system_key', 'online-store')->firstOrFail();
    }
}
