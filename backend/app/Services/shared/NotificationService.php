<?php

namespace App\Services\shared;

use App\Models\Cart;
use App\Models\ContactUs;
use App\Models\OrderItemAllocation;
use App\Models\OrderRefusal;
use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\RestockRequest;
use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Support\ApiPresenter;
use App\Support\StaffNotificationKind;
use App\Support\StaffText;
use Illuminate\Support\Arr;

class NotificationService
{
    public const LOW_STOCK = 5;

    /** A long restock request names its first products and counts the rest. */
    private const NAMED_PRODUCTS = 3;

    public function notifyNewOrder(Cart $cart): void
    {
        $cart->loadMissing('customer.user', 'productCarts.allocations.store');

        $customerName = ApiPresenter::fullName(
            $cart->customer?->user?->first_name,
            $cart->customer?->user?->last_name,
        );

        $orderNumber = ApiPresenter::orderNumber($cart);
        $amount = number_format((float) ($cart->total_price_after_coupon ?? $cart->total_price_before_coupon ?? 0), 2, '.', '');

        $this->recordOnce(
            StaffNotificationKind::NewOrder,
            ['order_number' => $orderNumber, 'customer' => $customerName ?: null, 'amount' => $amount],
            [
                'audience' => 'admin',
                'store_id' => null,
                'type' => 'order',
                'title' => 'طلب جديد '.$orderNumber,
                'description' => sprintf('من %s بقيمة %s.', $this->customer($customerName), StaffText::money($amount)),
                // Links name a page the staff apps route, with the record in the query (staffRouter.mjs, #243).
                'link' => '/admin/orders?tab=all-orders&order='.$cart->id,
            ],
        );

        // 16.15: a branch hears of a customer order only through a fulfillment task assigned to it.
        $tasks = $cart->productCarts->flatMap->allocations->where('fulfillment_status', 'reserved');
        foreach ($tasks->groupBy('store_id') as $storeTasks) {
            $this->notifyFulfillmentAssigned($storeTasks->first(), withOrder: true);
        }
    }

    /**
     * Tells a branch manager that a fulfillment task was assigned to the branch: at checkout, or
     * later when the online manager replaces a shortage from that branch (16.15). The warehouse
     * and the online store are not branches and get no branch notification.
     *
     * @param  bool  $withOrder  the task comes with the new order itself, at checkout
     */
    public function notifyFulfillmentAssigned(OrderItemAllocation $task, bool $withOrder = false): void
    {
        $task->loadMissing('store', 'productCart.cart');
        if ($task->store?->kind !== 'physical' || $task->fulfillment_status !== 'reserved') {
            return;
        }

        $orderNumber = $task->productCart?->cart ? ApiPresenter::orderNumber($task->productCart->cart) : '';
        $this->recordOnce(
            StaffNotificationKind::FulfillmentTask,
            ['order_number' => $orderNumber, 'with_order' => $withOrder],
            [
                'audience' => 'store-manager',
                'store_id' => (int) $task->store_id,
                'type' => 'order',
                'title' => trim(($withOrder ? 'طلب جديد ' : 'مهمة تجهيز للطلب ').$orderNumber),
                'description' => $withOrder
                    ? 'لديك مهمة تجهيز لهذا الطلب إلى المتجر الإلكتروني.'
                    : 'أُسندت إلى فرعك، لإرسالها إلى المتجر الإلكتروني.',
                'link' => '/store/fulfillment-tasks?allocation='.$task->id,
            ],
        );
    }

    /**
     * Tells the online store that a branch or the warehouse does not have pieces of an order: somebody has to choose another
     * source while the customer waits (#404). The caller writes one for each report. What the online store counts itself,
     * «وصل أقل», tells the others only.
     */
    public function notifyOrderShortage(OrderItemAllocation $missing): void
    {
        $missing->loadMissing('store', 'productCart.product', 'productCart.cart');
        $line = $missing->productCart;
        $number = ApiPresenter::orderNumber($line->cart);
        SystemNotification::record(
            StaffNotificationKind::OrderShortage,
            [
                'order_number' => $number,
                'source' => $missing->store->englishName(),
                'product' => $line->product?->english_name ?? $line->soldName(),
                'quantity' => $missing->quantity,
            ],
            [
                'audience' => 'online-manager',
                'store_id' => null,
                'type' => 'order',
                'title' => 'نقص في الطلب '.StaffText::code($number),
                'description' => sprintf(
                    'الناقص %s من %s في %s. اختر مصدراً بديلاً، أو اتفق مع العميل.',
                    StaffText::count('piece', $missing->quantity),
                    StaffText::name($line->soldName()),
                    StaffText::name($missing->store->name),
                ),
                'link' => '/store/orders?tab=orders&order='.$line->cart_id,
            ],
        );
    }

    /**
     * Tells the manager of the branch a refused parcel comes back to (#194, #301). A parcel the
     * courier returns to the online store notifies no one: the online manager recorded it.
     */
    public function notifyRefusedParcel(OrderRefusal $refusal): void
    {
        $refusal->loadMissing('destinationStore', 'cart');
        if ($refusal->destinationStore?->kind !== 'physical' || ! $refusal->cart) {
            return;
        }

        $number = ApiPresenter::orderNumber($refusal->cart);
        $this->recordOnce(
            StaffNotificationKind::RefusedParcel,
            ['order_number' => $number],
            [
                'audience' => 'store-manager',
                'store_id' => (int) $refusal->destination_store_id,
                'type' => 'order',
                'title' => 'طرد مرفوض عند الاستلام '.StaffText::code($number),
                'description' => 'سيعيده المندوب إلى فرعك. استلمه وافحص قطعه من «طرود المندوب».',
                'link' => '/store/returns?section=parcels&open='.$refusal->id,
            ],
        );
    }

    /**
     * A contact message from before the first admin visit (ensureAdminNotifications()).
     * A new message is notified through its support conversation.
     */
    public function notifyNewContact(ContactUs $contactUs): void
    {
        $contactUs->loadMissing('customer.user', 'store');

        $customerName = ApiPresenter::fullName(
            $contactUs->customer?->user?->first_name,
            $contactUs->customer?->user?->last_name,
        );

        $this->recordOnce(
            StaffNotificationKind::ContactMessage,
            ['subject' => $contactUs->subject ?: null, 'customer' => $customerName ?: null],
            [
                'audience' => 'admin',
                'store_id' => null,
                'type' => 'message',
                'title' => 'رسالة جديدة من العملاء',
                'description' => $contactUs->subject
                    ? sprintf('"%s"، من %s.', StaffText::name($contactUs->subject), $this->customer($customerName))
                    : sprintf('بدون عنوان، من %s.', $this->customer($customerName)),
                'link' => '/admin/messages',
            ],
        );
    }

    /** The admin alone; the link opens this request on the board (#258). */
    public function notifyNewSpecialOrder(SpecialOrder $specialOrder): void
    {
        $specialOrder->loadMissing('customer.user');

        $customerName = ApiPresenter::fullName(
            $specialOrder->customer?->user?->first_name,
            $specialOrder->customer?->user?->last_name,
        );

        $organization = $specialOrder->isWholesale() ? $specialOrder->organization_name : null;

        $this->recordOnce(
            StaffNotificationKind::SpecialRequest,
            [
                'type' => $specialOrder->kind(),
                'number' => $specialOrder->id,
                'customer' => $customerName ?: null,
                'organization' => $organization,
            ],
            [
                'audience' => 'admin',
                'store_id' => null,
                'type' => 'message',
                'title' => $specialOrder->label().' جديد '.StaffText::code('#'.$specialOrder->id),
                'description' => 'من '.$this->customer($customerName).($organization ? ': '.StaffText::name($organization) : '').'.',
                'link' => '/admin/special-requests?request='.$specialOrder->id,
            ],
        );
    }

    /**
     * A branch manager's product request, told to the people who review it; the link opens the
     * review page (owner, 22 Dec 2026, #375). The online manager reviews additions and edits only,
     * so a restock request is for the admin alone (owner, 23 Dec 2026).
     */
    public function notifyNewProductRequest(ProductRequest|RestockRequest $request): void
    {
        $restock = $request instanceof RestockRequest;
        $type = $restock ? 'restock' : $request->type;
        $asked = $restock
            ? $request->loadMissing('lines.product')->lines->map(fn (ProductRequest $line): ?Product => $line->product)->filter()->values()
            : collect([$request->product])->filter();
        $products = $asked->pluck('name')->all() ?: array_values(array_filter([$restock ? null : $request->proposal['name'] ?? null]));
        // ADR 0038: the English sentence names a product and a branch in English where they have a name.
        $englishProducts = $asked->map(fn (Product $product): string => $product->english_name ?? $product->name)->all() ?: $products;

        $label = ['addition' => 'طلب إضافة', 'modification' => 'طلب تعديل', 'restock' => 'طلب تعبئة'][$type];
        $names = implode('، ', array_map(StaffText::name(...), array_slice($products, 0, self::NAMED_PRODUCTS)));
        $more = count($products) - self::NAMED_PRODUCTS;
        $description = 'من '.StaffText::name((string) $request->store?->name).($names === '' ? '' : ': '.$names).($more > 0 ? ' (+'.$more.')' : '').'.';

        $reviewPages = ['admin' => '/admin/products?tab=requests'];
        if (! $restock) {
            $reviewPages['online-manager'] = '/store/products?tab=review-requests';
        }
        foreach ($reviewPages as $audience => $page) {
            $this->recordOnce(
                StaffNotificationKind::ProductRequest,
                ['type' => $type, 'branch' => (string) $request->store?->englishName(), 'products' => $englishProducts],
                [
                    'audience' => $audience,
                    'store_id' => null,
                    'type' => 'alert',
                    'title' => $label.' جديد',
                    'description' => $description,
                    // The request's id as the review page lists it, which also keeps two requests on one day apart.
                    'link' => $page.'&request='.($restock ? 'restock-' : '').$request->id,
                ],
            );
        }
    }

    /**
     * Low stock reads where the product's stock lives (ADR 0043). A product with no balance rows
     * keeps the legacy products.amount and alerts the admin. Otherwise a physical branch hears of
     * its own available quantity, and the admin of the total across all locations.
     */
    public function notifyLowStock(Product $product, ?Store $onlyBranch = null): void
    {
        $balances = $product->stockBalances()->with('store')->orderBy('store_id')->get();
        $total = $balances->isEmpty()
            ? (int) $product->amount
            : $balances->sum(fn (StoreStockBalance $balance): int => $balance->availableQuantity());

        if (! $onlyBranch && $total <= self::LOW_STOCK) {
            $this->recordLowStock($product, $total, 'admin', null, '/admin/products?tab=warehouse&product='.$product->id);
        }

        foreach ($balances as $balance) {
            if ($balance->store?->kind !== 'physical' || $balance->availableQuantity() > self::LOW_STOCK
                || ($onlyBranch && (int) $balance->store_id !== (int) $onlyBranch->id)) {
                continue;
            }
            $this->recordLowStock(
                $product,
                $balance->availableQuantity(),
                'store-manager',
                (int) $balance->store_id,
                '/store/products?tab=inventory&product='.$product->id,
            );
        }
    }

    private function recordLowStock(Product $product, int $quantity, string $audience, ?int $storeId, string $link): void
    {
        $this->recordOnce(
            StaffNotificationKind::LowStock,
            ['product' => $product->english_name ?? $product->name, 'quantity' => $quantity],
            [
                'audience' => $audience,
                'store_id' => $storeId,
                'type' => 'alert',
                'title' => 'تنبيه مخزون منخفض',
                // The count stands after a colon, where «قطعتان» is right.
                'description' => sprintf('"%s"، الكمية المتبقية: %s.', StaffText::name($product->name), StaffText::count('piece', $quantity)),
                'link' => $link,
            ],
        );
    }

    /** A customer inside a sentence; one without a name is «عميل». */
    private function customer(string $name): string
    {
        return $name === '' ? 'عميل' : StaffText::name($name);
    }

    public function ensureAdminNotifications(): void
    {
        if (SystemNotification::query()->where('audience', 'admin')->exists()) {
            return;
        }

        Cart::query()
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (Cart $cart) => $this->notifyNewOrder($cart));

        ContactUs::query()
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (ContactUs $contactUs) => $this->notifyNewContact($contactUs));

        SpecialOrder::query()
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (SpecialOrder $specialOrder) => $this->notifyNewSpecialOrder($specialOrder));

        // The query applies notifyLowStock's admin rule, so well-stocked rows never fill the five slots.
        $available = 'CASE WHEN quantity > reserved_quantity THEN quantity - reserved_quantity ELSE 0 END';
        Product::query()
            ->where(fn ($query) => $query
                ->where(fn ($legacy) => $legacy->whereDoesntHave('stockBalances')->where('amount', '<=', self::LOW_STOCK))
                ->orWhereRaw("(SELECT SUM({$available}) FROM store_stock_balances WHERE store_stock_balances.product_id = products.id) <= ?", [self::LOW_STOCK]))
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (Product $product) => $this->notifyLowStock($product));
    }

    public function ensureStoreNotifications(Store $store): void
    {
        if (SystemNotification::query()
            ->where('audience', 'store-manager')
            ->where('store_id', $store->id)
            ->exists()) {
            return;
        }

        Cart::query()
            ->whereHas('productCarts.allocations', fn ($query) => $query->where('store_id', $store->id))
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (Cart $cart) => $this->notifyNewOrder($cart));

        // A branch's first alerts come from its own rows only (ADR 0043).
        Product::query()
            ->whereHas('stockBalances', fn ($query) => $query->where('store_id', $store->id)
                ->whereRaw('quantity <= reserved_quantity + ?', [self::LOW_STOCK]))
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (Product $product) => $this->notifyLowStock($product, $store));
    }

    public function markAllRead(string $audience, ?int $storeId = null, ?int $userId = null): void
    {
        SystemNotification::query()
            ->where(function ($query) use ($audience, $storeId, $userId): void {
                $query->where(function ($shared) use ($audience, $storeId): void {
                    $shared->whereNull('user_id')
                        ->where('audience', $audience)
                        ->when($storeId !== null, fn ($q) => $q->where('store_id', $storeId));
                });

                if ($userId !== null) {
                    $query->orWhere('user_id', $userId);
                }
            })
            ->update(['is_read' => true]);
    }

    /**
     * Drops a repeat within a day: the same title and link for the same reader. So a title keeps its
     * wording; the values that may change are in the description.
     *
     * @param  array<string, mixed>  $values
     * @param  array{audience: string, store_id: ?int, type: string, title: string, description: string, link: string}  $row
     *
     * @see SystemNotification::record()
     */
    private function recordOnce(StaffNotificationKind $kind, array $values, array $row): void
    {
        $exists = SystemNotification::query()
            ->where(Arr::except($row, 'description'))
            ->where('created_at', '>=', now()->subDay())
            ->exists();

        if (! $exists) {
            SystemNotification::record($kind, $values, $row);
        }
    }
}
