<?php

namespace App\Services\online;

use App\Mail\OrderCancelledMail;
use App\Mail\StoreRatingMail;
use App\Models\Cart;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\customers\OrderStockAllocator;
use App\Services\customers\OrderTotals;
use App\Services\messaging\FulfillmentMessageService;
use App\Services\messaging\FulfillmentStatusAnnouncer;
use App\Services\shared\NotificationService;
use App\Support\ApiPresenter;
use App\Support\DomesticDelivery;
use App\Support\OrderJourney;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class OnlineOrderFulfillmentService
{
    private const PAST_PREPARATION = ['cancelled', 'shipped', 'completed', 'returned', 'refused'];

    public function __construct(
        private readonly OrderStockAllocator $stockAllocator,
        private readonly FulfillmentMessageService $fulfillmentMessages,
        private readonly NotificationService $notifications,
        private readonly FulfillmentStatusAnnouncer $statusAnnouncer,
        private readonly OrderRefusalService $refusals,
    ) {}

    /** @return list<array<string, mixed>> */
    public function onlineOrders(): array
    {
        $orders = $this->onlineOrderQuery()->get();
        $noDefectRefusals = NoDefectRefusalCounts::forCustomers($orders->pluck('customer_id'));

        return $orders
            ->map(fn (Cart $cart): array => $this->mapOrder($cart, $noDefectRefusals))
            ->values()
            ->all();
    }

    /** @return array<string, mixed> */
    public function onlineOrder(int $orderId): array
    {
        $cart = $this->findOnlineOrder($orderId);

        return [...$this->mapOrder($cart), 'journey' => OrderJourney::of($cart)];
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
            ->with(['store', 'productCart.product', 'productCart.cart', 'messages'])
            ->oldest('id')
            ->get()
            ->map(fn (OrderItemAllocation $allocation): array => $this->mapTask($allocation, $destination))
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
                return $this->mapTask($allocation, $this->onlineStore());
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

            return $this->mapTask($allocation->fresh(['store', 'productCart.product', 'productCart.cart', 'messages']), $this->onlineStore());
        }, attempts: 3);

        $this->announceStatus($changedOrderId);

        return $result;
    }

    /** @return array<string, mixed> */
    public function reportShortage(Store $source, int $allocationId, User $actor, ?string $note): array
    {
        $changedOrderId = 0;
        $result = DB::transaction(function () use ($source, $allocationId, $actor, $note, &$changedOrderId): array {
            [$cart, $allocation] = $this->lockSourceAllocation($source, $allocationId);
            $changedOrderId = (int) $cart->id;
            if ($allocation->fulfillment_status === 'shortage') {
                return $this->mapTask($allocation, $this->onlineStore());
            }
            $this->assertBeforeShipment($cart);
            if ($allocation->fulfillment_status !== 'reserved') {
                throw new HttpException(409, 'لا يمكن الإبلاغ عن نقص بعد تسليم الحصة للنقل.');
            }

            $allocation->forceFill([
                'fulfillment_status' => 'shortage',
                'shortage_reported_by_user_id' => $actor->id,
                'shortage_reported_at' => now(),
                'shortage_note' => $note,
            ])->save();
            if ($allocation->stock_type === 'location') {
                $this->restoreWarehouseAllowance(
                    $allocation->productCart->product_id,
                    (int) $allocation->store_id,
                    (int) $allocation->quantity,
                );
            }

            return $this->mapTask($allocation->fresh(['store', 'productCart.product', 'productCart.cart', 'messages']), $this->onlineStore());
        }, attempts: 3);

        $this->announceStatus($changedOrderId);

        return $result;
    }

    /** @return array<string, mixed> */
    public function receive(int $orderId, int $allocationId, User $actor): array
    {
        $result = DB::transaction(function () use ($orderId, $allocationId, $actor): array {
            $cart = $this->findOnlineOrder($orderId, lock: true);
            $allocation = $this->lockOnlineAllocation($cart, $allocationId);
            $status = $allocation->fulfillment_status;

            if (in_array($status, ['received', 'cancelled_received'], true)) {
                return $this->mapAllocation($allocation);
            }
            if ($status !== 'in_transit') {
                throw new HttpException(409, 'لا يمكن تأكيد استلام هذه الحصة في حالتها الحالية.');
            }

            if (ApiPresenter::normalizeOrderStatus($cart->status) === 'cancelled') {
                $this->incrementOnlineBalance($allocation);
                $allocation->forceFill([
                    'fulfillment_status' => 'cancelled_received',
                    'received_by_user_id' => $actor->id,
                    'received_at' => now(),
                ])->save();
            } else {
                $this->assertBeforeShipment($cart);
                $allocation->forceFill([
                    'fulfillment_status' => 'received',
                    'received_by_user_id' => $actor->id,
                    'received_at' => now(),
                ])->save();
                if (ApiPresenter::normalizeOrderStatus($cart->status) === 'new') {
                    $cart->update(['status' => 'processing', 'processing_at' => $allocation->received_at]);
                }
            }

            return $this->mapAllocation($allocation->fresh(['store', 'messages', 'replacedBy.store']));
        }, attempts: 3);

        $this->announceStatus($orderId);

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

            return $this->mapAllocation($replacement->load(['store', 'messages', 'replacedBy.store']));
        }, attempts: 3);

        // The replacement is a task assigned to its source after checkout (16.15).
        $this->notifications->notifyFulfillmentAssigned($replacement);
        $this->announceStatus($orderId);

        return $result;
    }

    /** @return array<string, mixed> */
    public function cancelOrder(int $orderId, User $actor): array
    {
        $result = DB::transaction(function () use ($orderId, $actor): array {
            $cart = $this->findOnlineOrder($orderId, lock: true);
            $status = ApiPresenter::normalizeOrderStatus($cart->status);
            if ($status === 'cancelled') {
                return $this->mapOrder($this->findOnlineOrder($orderId));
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

            return $this->mapOrder($this->findOnlineOrder($orderId));
        }, attempts: 3);

        $this->announceStatus($orderId);

        return $result;
    }

    /** @return array<string, mixed> */
    public function shipOrder(int $orderId, User $actor, float $agreedShippingPrice): array
    {
        return DB::transaction(function () use ($orderId, $actor, $agreedShippingPrice): array {
            $cart = $this->findOnlineOrder($orderId, lock: true);
            $status = ApiPresenter::normalizeOrderStatus($cart->status);
            if ($status === 'shipped') {
                return ['order' => $this->mapOrder($cart), 'parcel_count' => 1];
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
            DB::afterCommit(fn () => $this->announceStatus($orderId));

            return ['order' => $this->mapOrder($this->findOnlineOrder($orderId)), 'parcel_count' => 1];
        }, attempts: 3);
    }

    /** @return array<string, mixed> */
    public function deliverOrder(int $orderId, User $actor): array
    {
        $result = DB::transaction(function () use ($orderId, $actor): array {
            $this->markDelivered($this->findOnlineOrder($orderId, lock: true), $actor);

            return $this->mapOrder($this->findOnlineOrder($orderId));
        }, attempts: 3);

        $this->announceStatus($orderId);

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

    private function announceStatus(int $orderId): void
    {
        $this->statusAnnouncer->announce($orderId, 'OnlineOrderFulfillmentService.announceStatus');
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

        return $this->mapMessage($message);
    }

    private function onlineOrderQuery(): Builder
    {
        return Cart::query()
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->whereHas('productCarts.allocations')
            ->with([
                'customer.user',
                'shipping',
                'productCarts.product',
                'productCarts.allocations.store',
                'productCarts.allocations.messages',
                'productCarts.allocations.replacedBy.store',
                'productCarts.returnAcceptances',
                'productCarts.allocations.replacementFor.store',
                'deliveredBy',
                'refusal.destinationStore',
                'refusal.refusedBy',
                'refusal.receivedBy',
                'refusal.units',
            ])
            ->orderByRaw('COALESCE(placed_at, created_at) DESC')
            ->latest('id');
    }

    private function findOnlineOrder(int $orderId, bool $lock = false): Cart
    {
        $query = $this->onlineOrderQuery()->whereKey($orderId);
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
        if ($this->isPastPreparation($cart)) {
            throw new HttpException(409, 'لم يعد هذا الطلب قابلاً للتجهيز.');
        }
    }

    /** Cancelled, shipped or final: the order can no longer be prepared, cancelled or shipped. */
    private function isPastPreparation(Cart $cart): bool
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
        $this->restoreWarehouseAllowance($productCart->product_id, (int) $allocation->store_id, (int) $allocation->quantity);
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

    private function restoreWarehouseAllowance(?int $productId, int $storeId, int $quantity): void
    {
        if (! $productId || Store::query()->whereKey($storeId)->value('system_key') !== 'central-warehouse') {
            return;
        }

        $affected = OnlineWarehouseAllowance::query()
            ->where('product_id', $productId)
            ->where('consumed_quantity', '>=', $quantity)
            ->decrement('consumed_quantity', $quantity, ['updated_at' => now()]);
        if ($affected !== 1) {
            throw new HttpException(409, 'تعذّرت إعادة منحة المستودع للرصيد.');
        }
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

    /**
     * @param  array<int, int>|null  $noDefectRefusals  a list's preloaded counts (#303)
     * @return array<string, mixed>
     */
    private function mapOrder(Cart $cart, ?array $noDefectRefusals = null): array
    {
        $shippingFee = (float) ($cart->shipping?->shipping_fee ?? 0);
        $shipping = ApiPresenter::mapShipping($cart->shipping);
        $itemsTotal = (float) ($cart->total_price_after_coupon ?? $cart->total_price_before_coupon ?? $cart->productCarts->sum('sum_price'));
        $wrappingFee = OrderTotals::legacyWrappingCost($cart->shipping?->wrapping_type);

        // Deliver and refuse both end a shipped parcel (#297).
        $shippedParcel = ApiPresenter::normalizeOrderStatus($cart->status) === 'shipped' && $cart->shipped_at !== null;
        $domestic = DomesticDelivery::includes($cart);

        return [
            'id' => $cart->id,
            'order_number' => ApiPresenter::orderNumber($cart),
            'status' => ApiPresenter::normalizeOrderStatus($cart->status),
            'status_label' => ApiPresenter::orderStatusLabel($cart->status),
            'customer' => [
                'name' => ApiPresenter::fullName($cart->customer?->user?->first_name, $cart->customer?->user?->last_name),
                'email' => $cart->customer?->user?->email,
                'phone' => $cart->shipping?->recipient_phone ?? $cart->customer?->user?->phone,
            ],
            ...ApiPresenter::paymentMethod($cart->payment_method),
            'item_total' => round($itemsTotal, 2),
            'shipping_fee' => round($shippingFee, 2),
            'wrapping_fee' => $wrappingFee,
            'total' => round($itemsTotal + $shippingFee + $wrappingFee, 2),
            'shipping' => $shipping,
            'max_agreed_shipping_price' => Shipping::MAX_AGREED_SHIPPING_PRICE,
            'placed_at' => $cart->placed_at ?? $cart->created_at,
            'shipped_at' => $cart->shipped_at,
            'cancelled_at' => $cart->cancelled_at,
            'parcel_count' => $cart->shipped_at ? 1 : 0,
            'delivered_at' => $cart->completed_at,
            'delivered_by' => OrderRefusalService::person($cart->deliveredBy),
            'refusal' => $this->refusals->mapRefusal($cart->refusal),
            'is_domestic' => $domestic,
            'can_deliver' => $shippedParcel,
            'can_refuse' => $shippedParcel && $domestic,
            'refusal_destinations' => $this->refusals->destinations(),
            'customer_no_defect_refusals' => NoDefectRefusalCounts::of($cart->customer_id, $noDefectRefusals),
            'can_cancel' => ! $this->isPastPreparation($cart),
            'can_ship' => in_array(ApiPresenter::normalizeOrderStatus($cart->status), ['new', 'processing'], true)
                && $cart->productCarts->flatMap->allocations->every(fn (OrderItemAllocation $allocation): bool => in_array($allocation->fulfillment_status, ['received', 'replaced'], true)),
            'items' => $cart->productCarts->map(function ($line) use ($cart): array {
                $snapshot = $line->product_snapshot ?? [];
                $allocations = $line->allocations->map(fn (OrderItemAllocation $allocation): array => $this->mapAllocation($allocation, $cart))
                    ->values()
                    ->all();

                return [
                    'id' => $line->id,
                    'product_id' => $line->product_id,
                    'product_name' => $snapshot['name'] ?? $line->product?->name ?? 'منتج غير متاح',
                    'quantity' => (int) $line->count,
                    'returned_ordinals' => $line->returnedOrdinals(),
                    'unit_price' => $this->unitPrice($line),
                    'line_total' => (float) ($line->sum_price ?? 0),
                    'allocations' => $allocations,
                ];
            })->values()->all(),
        ];
    }

    private function unitPrice(ProductCart $line): float
    {
        return (int) $line->count > 0 ? round((float) $line->sum_price / (int) $line->count, 2) : 0;
    }

    /** @return array<string, mixed> */
    private function mapTask(OrderItemAllocation $allocation, Store $destination): array
    {
        $order = $allocation->productCart->cart;

        return [
            'id' => $allocation->id,
            'order_number' => ApiPresenter::orderNumber($order),
            'order_status' => ApiPresenter::normalizeOrderStatus($order->status),
            'order_cancelled' => ApiPresenter::normalizeOrderStatus($order->status) === 'cancelled',
            'product_name' => $allocation->productCart->product_snapshot['name'] ?? $allocation->productCart->product?->name ?? 'منتج غير متاح',
            'unit_price' => $this->unitPrice($allocation->productCart),
            'quantity' => (int) $allocation->quantity,
            'source_name' => $allocation->store?->name,
            'destination' => ['name' => $destination->name],
            'status' => $allocation->fulfillment_status,
            'status_label' => $this->statusLabel($allocation->fulfillment_status),
            // When the piece reached each stop of its way, and since when it waits for the shop.
            'reserved_at' => $allocation->created_at,
            'handed_off_at' => $allocation->handed_off_at,
            'received_at' => $allocation->received_at,
            'shortage_reported_at' => $allocation->shortage_reported_at,
            'shortage_note' => $allocation->shortage_note,
            'messages' => $allocation->messages->map(fn (OrderFulfillmentMessage $message): array => $this->mapMessage($message))->values()->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function mapAllocation(OrderItemAllocation $allocation, ?Cart $cart = null): array
    {
        $allocation->loadMissing(['store', 'messages', 'replacedBy.store', 'replacementFor.store', 'productCart.cart']);
        $cart ??= $allocation->productCart?->cart;

        return [
            'id' => $allocation->id,
            'source' => [
                'id' => $allocation->store?->id,
                'name' => $allocation->store?->name,
                'kind' => $allocation->store?->kind,
            ],
            'destination' => ['name' => $this->onlineStore()->name],
            'quantity' => (int) $allocation->quantity,
            'stock_type' => $allocation->stock_type,
            'status' => $allocation->fulfillment_status,
            'status_label' => $this->statusLabel($allocation->fulfillment_status),
            'order_cancelled' => $cart && ApiPresenter::normalizeOrderStatus($cart->status) === 'cancelled',
            'shortage_note' => $allocation->shortage_note,
            'replacement_for' => $allocation->replacementFor ? [
                'allocation_id' => $allocation->replacementFor->id,
                'source_name' => $allocation->replacementFor->store?->name,
            ] : null,
            'replacement' => $allocation->replacedBy ? [
                'allocation_id' => $allocation->replacedBy->id,
                'source_name' => $allocation->replacedBy->store?->name,
            ] : null,
            'alternatives' => $allocation->fulfillment_status === 'shortage'
                ? $this->stockAllocator->suggestedAlternativeSources($allocation)
                : [],
            'messages' => $allocation->messages->map(fn (OrderFulfillmentMessage $message): array => $this->mapMessage($message))->values()->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function mapMessage(OrderFulfillmentMessage $message): array
    {
        return [
            'id' => $message->id,
            'sender' => $message->actor_name,
            'body' => $message->body,
            'created_at' => $message->created_at,
        ];
    }

    private function statusLabel(string $status): string
    {
        return match ($status) {
            'reserved' => 'للتجهيز',
            'in_transit' => 'بالطريق إلى الأونلاين',
            'received' => 'مستلم لدى الأونلاين',
            'shortage' => 'نقص قيد التحقق',
            'replaced' => 'استُبدلت بمصدر آخر',
            'cancelled_at_source' => 'أُلغي وأعيد إلى المصدر',
            'cancelled_received' => 'أُلغي وأعيد إلى رصيد الأونلاين',
            'cancelled_shortage' => 'أُلغي بعد الإبلاغ عن النقص',
            default => $status,
        };
    }

    private function onlineStore(): Store
    {
        return Store::query()->where('system_key', 'online-store')->firstOrFail();
    }
}
