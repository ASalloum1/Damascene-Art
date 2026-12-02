<?php

namespace App\Services\shared;

use App\Models\Cart;
use App\Models\ContactUs;
use App\Models\Product;
use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\SystemNotification;
use App\Support\ApiPresenter;

class NotificationService
{
    public function notifyNewOrder(Cart $cart): void
    {
        $cart->loadMissing('customer.user', 'productCarts.product.category.store', 'productCarts.allocations.store');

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

        $this->createNotification('admin', null, 'order', $title, $description, '/admin/orders/'.$cart->id);

        $allocations = $cart->productCarts->flatMap->allocations;
        if ($allocations->isNotEmpty()) {
            foreach ($allocations->where('fulfillment_status', 'reserved')->groupBy('store_id') as $storeId => $tasks) {
                if ($tasks->first()->store?->kind !== 'physical') {
                    continue;
                }
                $this->createNotification('store-manager', (int) $storeId, 'order', $title,
                    'لديك مهمة تجهيز لهذا الطلب إلى المتجر الإلكتروني.', '/store/order-fulfillment-tasks');
            }

            return;
        }

        $storeIds = $cart->productCarts
            ->map(fn ($productCart) => $productCart->product?->category?->store_id)
            ->filter()
            ->unique()
            ->values();

        foreach ($storeIds as $storeId) {
            $this->createNotification(
                'store-manager',
                (int) $storeId,
                'order',
                $title,
                $description,
                '/store/orders/'.$cart->id,
            );
        }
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

        if ($contactUs->store_id) {
            $this->createNotification(
                'store-manager',
                (int) $contactUs->store_id,
                'message',
                'رسالة جديدة من العملاء',
                $description,
                '/store/messages',
            );
        }
    }

    public function notifyNewSpecialOrder(SpecialOrder $specialOrder): void
    {
        $specialOrder->loadMissing('customer.user', 'store');

        $customerName = ApiPresenter::fullName(
            $specialOrder->customer?->user?->first_name,
            $specialOrder->customer?->user?->last_name,
        );

        $description = sprintf(
            'طلب مخصص جديد من %s في تصنيف %s.',
            $customerName ?: 'عميل',
            $specialOrder->category ?: 'غير محدد',
        );

        $this->createNotification('admin', null, 'message', 'طلب مخصص جديد', $description, '/admin/messages');

        if ($specialOrder->store_id) {
            $this->createNotification(
                'store-manager',
                (int) $specialOrder->store_id,
                'message',
                'طلب مخصص جديد',
                $description,
                '/store/messages',
            );
        }
    }

    public function notifyLowStock(Product $product): void
    {
        $product->loadMissing('category.store');

        if ((int) $product->amount > 5) {
            return;
        }

        $description = sprintf(
            'المنتج "%s" انخفض مخزونه إلى %d قطعة.',
            $product->name,
            (int) $product->amount,
        );

        $this->createNotification('admin', null, 'alert', 'تنبيه مخزون منخفض', $description, '/admin/products/'.$product->id);

        if ($product->category?->store_id) {
            $this->createNotification(
                'store-manager',
                (int) $product->category->store_id,
                'alert',
                'تنبيه مخزون منخفض',
                $description,
                '/store/products/'.$product->id,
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
            ->whereHas('productCarts.product.category', fn ($query) => $query->where('store_id', $store->id))
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (Cart $cart) => $this->notifyNewOrder($cart));

        ContactUs::query()
            ->where('store_id', $store->id)
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (ContactUs $contactUs) => $this->notifyNewContact($contactUs));

        SpecialOrder::query()
            ->where('store_id', $store->id)
            ->latest('id')
            ->limit(5)
            ->get()
            ->each(fn (SpecialOrder $specialOrder) => $this->notifyNewSpecialOrder($specialOrder));

        Product::query()
            ->whereHas('category', fn ($query) => $query->where('store_id', $store->id))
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
