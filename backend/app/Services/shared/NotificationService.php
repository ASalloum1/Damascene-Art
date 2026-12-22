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

class NotificationService
{
    private const LOW_STOCK = 5;

    /** A long restock request names its first products and counts the rest. */
    private const NAMED_PRODUCTS = 3;

    public function notifyNewOrder(Cart $cart): void
    {
        $cart->loadMissing('customer.user', 'productCarts.allocations.store');

        $customerName = ApiPresenter::fullName(
            $cart->customer?->user?->first_name,
            $cart->customer?->user?->last_name,
        );

        $title = 'طلب جديد '.ApiPresenter::orderNumber($cart);
        $description = trim(sprintf(
            'تم استلام طلب جديد من %s بقيمة $%s.',
            $customerName ?: 'عميل',
            number_format((float) ($cart->total_price_after_coupon ?? $cart->total_price_before_coupon ?? 0), 2, '.', ''),
        ));

        // Links name a page the staff apps route, with the record in the query (staffRouter.mjs, #243).
        $this->createNotification('admin', null, 'order', $title, $description, '/admin/orders?tab=all-orders&order='.$cart->id);

        // 16.15: a branch hears of a customer order only through a fulfillment task assigned to it.
        $tasks = $cart->productCarts->flatMap->allocations->where('fulfillment_status', 'reserved');
        foreach ($tasks->groupBy('store_id') as $storeTasks) {
            $this->notifyFulfillmentAssigned($storeTasks->first(), $title, 'لديك مهمة تجهيز لهذا الطلب إلى المتجر الإلكتروني.');
        }
    }

    /**
     * Tells a branch manager that a fulfillment task was assigned to the branch: at checkout, or
     * later when the online manager replaces a shortage from that branch (16.15). The warehouse
     * and the online store are not branches and get no branch notification.
     */
    public function notifyFulfillmentAssigned(OrderItemAllocation $task, ?string $title = null, ?string $description = null): void
    {
        $task->loadMissing('store', 'productCart.cart');
        if ($task->store?->kind !== 'physical' || $task->fulfillment_status !== 'reserved') {
            return;
        }

        $orderNumber = $task->productCart?->cart ? ApiPresenter::orderNumber($task->productCart->cart) : '';
        $this->createNotification(
            'store-manager',
            (int) $task->store_id,
            'order',
            $title ?? trim('مهمة تجهيز للطلب '.$orderNumber),
            $description ?? 'أُسندت إلى فرعك مهمة تجهيز لهذا الطلب إلى المتجر الإلكتروني.',
            '/store/fulfillment-tasks?allocation='.$task->id,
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

        // ADR 0039: plain text, so the LTR order number sits in a Unicode isolate.
        $number = ApiPresenter::orderNumber($refusal->cart);
        $orderNumber = "\u{2066}".$number."\u{2069}";
        $this->createNotification(
            'store-manager',
            (int) $refusal->destination_store_id,
            'order',
            'طرد مرفوض عند الاستلام '.$orderNumber,
            'رفض الزبون الطلب '.$orderNumber.' عند الاستلام، وسيعيد المندوب الطرد إلى فرعك. استلمه وافحص قطعه من «طرود المندوب».',
            '/store/returns?section=parcels&open='.$refusal->id,
            translation: ['key' => 'refused_parcel', 'order_number' => $number],
        );
    }

    public function notifyNewContact(ContactUs $contactUs): void
    {
        $contactUs->loadMissing('customer.user', 'store');

        $customerName = ApiPresenter::fullName(
            $contactUs->customer?->user?->first_name,
            $contactUs->customer?->user?->last_name,
        );

        $description = sprintf(
            'رسالة جديدة بعنوان "%s" من %s.',
            $contactUs->subject ?: 'بدون عنوان',
            $customerName ?: 'عميل',
        );

        $this->createNotification('admin', null, 'message', 'رسالة جديدة من العملاء', $description, '/admin/messages');
    }

    /** The admin alone; the link opens this request on the board (#258). */
    public function notifyNewSpecialOrder(SpecialOrder $specialOrder): void
    {
        $specialOrder->loadMissing('customer.user');

        $customerName = ApiPresenter::fullName(
            $specialOrder->customer?->user?->first_name,
            $specialOrder->customer?->user?->last_name,
        );

        $wholesale = $specialOrder->isWholesale();
        $title = SpecialOrder::typeLabel($specialOrder->type).' جديد';
        $description = sprintf('%s #%d من %s', $title, $specialOrder->id, $customerName ?: 'زبون')
            .($wholesale ? ': '.$specialOrder->organization_name.'.' : '.');

        $this->createNotification(
            'admin',
            null,
            'message',
            $title,
            $description,
            '/admin/special-requests?request='.$specialOrder->id,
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
        $products = $restock
            ? $request->loadMissing('lines.product')->lines->map(fn (ProductRequest $line): ?string => $line->product?->name)->filter()->values()->all()
            : array_values(array_filter([$request->product?->name ?? $request->proposal['name'] ?? null]));
        $branch = (string) $request->store?->name;

        $label = ['addition' => 'طلب إضافة', 'modification' => 'طلب تعديل', 'restock' => 'طلب تعبئة'][$type];
        // ADR 0039: plain text, so each name sits in a Unicode isolate.
        $names = implode('، ', array_map(fn (string $name): string => "\u{2068}".$name."\u{2069}", array_slice($products, 0, self::NAMED_PRODUCTS)));
        $more = count($products) - self::NAMED_PRODUCTS;
        $description = $label." من \u{2068}".$branch."\u{2069}".($names === '' ? '' : ': '.$names).($more > 0 ? ' (+'.$more.')' : '').'.';

        $reviewPages = ['admin' => '/admin/products?tab=requests'];
        if (! $restock) {
            $reviewPages['online-manager'] = '/store/products?tab=review-requests';
        }
        foreach ($reviewPages as $audience => $page) {
            $this->createNotification(
                $audience,
                null,
                'alert',
                $label.' جديد',
                $description,
                // The request's id as the review page lists it, which also keeps two requests on one day apart.
                $page.'&request='.($restock ? 'restock-' : '').$request->id,
                translation: ['key' => 'product_request', 'type' => $type, 'branch' => $branch, 'products' => $products],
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
            $this->createNotification('admin', null, 'alert', 'تنبيه مخزون منخفض', $this->lowStockText($product, $total), '/admin/products?tab=warehouse&product='.$product->id);
        }

        foreach ($balances as $balance) {
            if ($balance->store?->kind !== 'physical' || $balance->availableQuantity() > self::LOW_STOCK
                || ($onlyBranch && (int) $balance->store_id !== (int) $onlyBranch->id)) {
                continue;
            }
            $this->createNotification(
                'store-manager',
                (int) $balance->store_id,
                'alert',
                'تنبيه مخزون منخفض',
                $this->lowStockText($product, $balance->availableQuantity()),
                '/store/products?tab=inventory&product='.$product->id,
            );
        }
    }

    private function lowStockText(Product $product, int $quantity): string
    {
        return sprintf('المنتج "%s" انخفض مخزونه إلى %d قطعة.', $product->name, $quantity);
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

    private function createNotification(
        string $audience,
        ?int $storeId,
        string $type,
        string $title,
        string $description,
        ?string $link = null,
        ?array $translation = null,
    ): void {
        $exists = SystemNotification::query()
            ->where('audience', $audience)
            ->where('store_id', $storeId)
            ->where('type', $type)
            ->where('title', $title)
            ->where('link', $link)
            ->where('created_at', '>=', now()->subDay())
            ->exists();

        if ($exists) {
            return;
        }

        SystemNotification::query()->create([
            'audience' => $audience,
            'store_id' => $storeId,
            'type' => $type,
            'title' => $title,
            'description' => $description,
            'translation' => $translation,
            'link' => $link,
            'is_read' => false,
        ]);
    }
}
