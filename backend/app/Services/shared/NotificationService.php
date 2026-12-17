<?php

namespace App\Services\shared;

use App\Models\Cart;
use App\Models\ContactUs;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\SystemNotification;
use App\Support\ApiPresenter;

class NotificationService
{
    public function notifyNewOrder(Cart $cart): void
    {
        $cart->loadMissing('customer.user', 'productCarts.allocations.store');

        $customerName = ApiPresenter::fullName(
            $cart->customer?->user?->first_name,
            $cart->customer?->user?->last_name,
        );

        $title = 'طلب جديد '.ApiPresenter::orderNumber($cart);
        $description = trim(sprintf(
            'تم استلام طلب جديد من %s بقيمة %s$.',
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

    public function notifyLowStock(Product $product): void
    {
        if ((int) $product->amount > 5) {
            return;
        }

        $description = sprintf(
            'المنتج "%s" انخفض مخزونه إلى %d قطعة.',
            $product->name,
            (int) $product->amount,
        );

        $this->createNotification('admin', null, 'alert', 'تنبيه مخزون منخفض', $description, '/admin/products?tab=warehouse&product='.$product->id);

        // Every branch holding the product hears of it (ADR 0043), not the category's branch.
        $branchIds = $product->stockBalances()
            ->whereHas('store', fn ($query) => $query->where('kind', 'physical'))
            ->orderBy('store_id')
            ->pluck('store_id');
        foreach ($branchIds as $storeId) {
            $this->createNotification(
                'store-manager',
                (int) $storeId,
                'alert',
                'تنبيه مخزون منخفض',
                $description,
                '/store/products?tab=inventory&product='.$product->id,
            );
        }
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

        Product::query()
            ->where('amount', '<=', 5)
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

        Product::query()
            ->whereHas('stockBalances', fn ($query) => $query->where('store_id', $store->id))
            ->where('amount', '<=', 5)
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (Product $product) => $this->notifyLowStock($product));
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
            'link' => $link,
            'is_read' => false,
        ]);
    }
}
