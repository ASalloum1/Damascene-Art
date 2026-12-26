<?php

namespace App\Support;

use App\Http\Resources\Stores\StoreRefResource;
use App\Models\Cart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

class ApiPresenter
{
    public static function fullName(?string $firstName, ?string $lastName): string
    {
        return trim(implode(' ', array_filter([$firstName, $lastName])));
    }

    /**
     * A store as other records name it. English pages name the online store and the
     * warehouse by their kind, because only the Arabic name is stored.
     *
     * @return array{id: int, name: string, kind: string}|null
     */
    public static function storeRef(?Store $store): ?array
    {
        return $store ? StoreRefResource::make($store)->resolve() : null;
    }

    public static function nameOrEmail(?User $user): ?string
    {
        if (! $user) {
            return null;
        }

        $name = trim($user->first_name.' '.$user->last_name);

        return $name !== '' ? $name : $user->email;
    }

    public static function roleLabel(?string $type): string
    {
        return match ($type) {
            'admin' => 'أدمن',
            'store-manager' => 'مدير متجر',
            'online-manager' => 'مدير المتجر الإلكتروني',
            'customers' => 'عميل',
            default => 'غير معروف',
        };
    }

    public static function normalizeUserStatus(?string $status): string
    {
        return self::normalizeMappedValue($status, [
            'active' => ['active', 'نشط', 'enabled', 'open'],
            'disabled' => ['disabled', 'inactive', 'معطل', 'معطّل', 'closed'],
        ], 'active');
    }

    public static function userStatusLabel(?string $status): string
    {
        return match (self::normalizeUserStatus($status)) {
            'disabled' => 'معطّل',
            default => 'نشط',
        };
    }

    public static function normalizeStoreStatus(?string $status): string
    {
        return self::normalizeMappedValue($status, [
            'active' => ['active', 'open', 'نشط'],
            'disabled' => ['disabled', 'closed', 'معطل', 'معطّل'],
        ], 'active');
    }

    public static function storeStatusLabel(?string $status): string
    {
        return match (self::normalizeStoreStatus($status)) {
            'disabled' => 'معطّل',
            default => 'نشط',
        };
    }

    public static function normalizeProductStatus(?string $status): string
    {
        return self::normalizeMappedValue($status, [
            'active' => ['active', 'available', 'نشط'],
            'hidden' => ['hidden', 'مخفي'],
            'out_of_stock' => ['out_of_stock', 'out-of-stock', 'نفد المخزون', 'sold_out'],
        ], 'active');
    }

    public static function productStatusLabel(?string $status): string
    {
        return match (self::normalizeProductStatus($status)) {
            'hidden' => 'مخفي',
            'out_of_stock' => 'نفد المخزون',
            default => 'نشط',
        };
    }

    public static function normalizeOrderStatus(?string $status): string
    {
        return self::normalizeMappedValue($status, self::orderStatusMap(), 'new');
    }

    /** @return list<string> */
    public static function orderStatusAliases(array $statuses): array
    {
        $map = self::orderStatusMap();

        return array_merge(...array_map(fn (string $status): array => $map[$status] ?? [], $statuses));
    }

    private static function orderStatusMap(): array
    {
        return [
            'cart' => ['in-progres', 'in_progress', 'cart'],
            'new' => ['new', 'pending', 'جديد'],
            'processing' => ['processing', 'preparing', 'قيد التجهيز'],
            'shipped' => ['shipped', 'تم الشحن'],
            'completed' => ['completed', 'delivered', 'تم التسليم', 'مكتمل'],
            'cancelled' => ['cancelled', 'canceled', 'ملغي'],
            'returned' => ['returned', 'مرتجع'],
            'refused' => ['refused', 'refused_at_delivery', 'مرفوض عند الاستلام'],
        ];
    }

    public static function orderStatusLabel(?string $status): string
    {
        return match (self::normalizeOrderStatus($status)) {
            'processing' => 'قيد التجهيز',
            'shipped' => 'تم الشحن',
            'completed' => 'تم التسليم',
            'cancelled' => 'ملغي',
            'returned' => 'مرتجع',
            'refused' => 'مرفوض عند الاستلام',
            default => 'جديد',
        };
    }

    public static function normalizePaymentMethod(?string $paymentMethod): string
    {
        return self::normalizeMappedValue($paymentMethod, [
            'credit_card' => ['credit_card', 'card', 'بطاقة ائتمان', 'visa', 'mastercard'],
            'paypal' => ['paypal', 'باي بال'],
            'bank_transfer' => ['bank_transfer', 'bank', 'تحويل بنكي'],
            'cash_on_delivery' => ['cash_on_delivery', 'cod', 'cash', 'دفع عند التسليم'],
        ], 'unknown');
    }

    public static function paymentMethodLabel(?string $paymentMethod): string
    {
        return self::paymentMethod($paymentMethod)['payment_method_label'];
    }

    /** @return array{payment_method: string, payment_method_label: string, payment_method_label_en: string} */
    public static function paymentMethod(?string $paymentMethod): array
    {
        $method = self::normalizePaymentMethod($paymentMethod);
        [$ar, $en] = match ($method) {
            'cash_on_delivery' => ['الدفع عند الاستلام', 'Cash on delivery'],
            // Existing orders retain the payment method saved at checkout.
            'paypal' => ['PayPal', 'PayPal'],
            'bank_transfer' => ['تحويل بنكي', 'Bank transfer'],
            'credit_card' => ['بطاقة ائتمان', 'Credit card'],
            default => ['طريقة دفع غير معروفة', 'Unknown payment method'],
        };

        return [
            'payment_method' => $method,
            'payment_method_label' => $ar,
            'payment_method_label_en' => $en,
        ];
    }

    public static function normalizeShippingType(?string $shippingType): string
    {
        return self::normalizeMappedValue($shippingType, [
            'standard' => ['standard', 'economy', 'عادي'],
            'express' => ['express', 'سريع'],
        ], 'standard');
    }

    public static function shippingTypeLabel(?string $shippingType): string
    {
        return match (self::normalizeShippingType($shippingType)) {
            'express' => 'شحن سريع',
            default => 'شحن عادي',
        };
    }

    public static function normalizeWrappingType(?string $wrappingType): string
    {
        return self::normalizeMappedValue($wrappingType, [
            'standard' => ['standard', 'normal', 'عادي'],
            'wooden_box' => ['wooden_box', 'wooden', 'صندوق خشبي فاخر'],
            'gift' => ['gift', 'gift_wrap', 'تغليف هدايا مزخرف'],
        ], 'standard');
    }

    public static function wrappingTypeLabel(?string $wrappingType): string
    {
        return match (self::normalizeWrappingType($wrappingType)) {
            'wooden_box' => 'صندوق خشبي فاخر',
            'gift' => 'تغليف هدايا مزخرف',
            default => 'تغليف عادي',
        };
    }

    public static function normalizeMessageStatus(?string $status): string
    {
        return self::normalizeMappedValue($status, [
            'new' => ['new', 'جديد'],
            'in_progress' => ['in_progress', 'processing', 'قيد المعالجة'],
            'replied' => ['replied', 'answered', 'تم الرد'],
            'closed' => ['closed', 'مغلق'],
        ], 'new');
    }

    public static function messageStatusLabel(?string $status): string
    {
        return match (self::normalizeMessageStatus($status)) {
            'in_progress' => 'قيد المعالجة',
            'replied' => 'تم الرد',
            'closed' => 'مغلق',
            default => 'جديد',
        };
    }

    private const REVIEW_STATUSES = [
        'published' => ['published', 'approved', 'منشور'],
        'pending' => ['pending', 'بانتظار'],
        'rejected' => ['rejected', 'مرفوض'],
    ];

    public static function normalizeReviewStatus(?string $status): string
    {
        return self::normalizeMappedValue($status, self::REVIEW_STATUSES, 'pending');
    }

    /**
     * Every stored spelling of one normalized review status.
     *
     * @return list<string>
     */
    public static function reviewStatusAliases(string $status): array
    {
        return self::REVIEW_STATUSES[$status] ?? [];
    }

    public static function reviewStatusLabel(?string $status): string
    {
        return match (self::normalizeReviewStatus($status)) {
            'published' => 'منشور',
            'rejected' => 'مرفوض',
            default => 'بانتظار',
        };
    }

    public static function messageTypeLabel(string $type): string
    {
        return match ($type) {
            'special_order' => 'طلبات مخصصة',
            'complaint' => 'شكاوى',
            'suggestion' => 'اقتراحات',
            default => 'استفسارات',
        };
    }

    public static function notificationTypeLabel(string $type): string
    {
        return match ($type) {
            'order' => 'طلب',
            'alert' => 'تنبيه',
            'message' => 'رسالة',
            'financial' => 'مالية',
            'user' => 'مستخدم',
            default => $type,
        };
    }

    public static function orderNumber(Cart $cart): string
    {
        if ($cart->order_number) {
            return $cart->order_number;
        }

        $date = BusinessDay::containing($cart->placed_at ?? $cart->created_at ?? now())->start->format('Ymd');

        return 'ORD-'.$date.'-'.str_pad((string) $cart->id, 4, '0', STR_PAD_LEFT);
    }

    /**
     * The customer's order adds `pay_courier_separately`.
     *
     * @return array<string, mixed>|null
     *
     * @scramble-return array{
     *     id: int, recipient_name: string|null, recipient_phone: string|null, country: string|null, street: string|null, city: string|null,
     *     zip_code: string|null, shipping_type: string, shipping_type_label: string, wrapping_type: string|null, wrapping_type_label: string|null,
     *     shipping_fee: float|null, agreed_shipping_price: float|null, created_at: string, updated_at: string, pay_courier_separately?: bool,
     * }|null
     */
    public static function mapShipping(?Shipping $shipping): ?array
    {
        if (! $shipping) {
            return null;
        }

        return [
            'id' => $shipping->id,
            'recipient_name' => $shipping->recipient_name,
            'recipient_phone' => $shipping->recipient_phone,
            'country' => $shipping->country,
            'street' => $shipping->street,
            'city' => $shipping->city,
            'zip_code' => $shipping->zip_code,
            'shipping_type' => self::normalizeShippingType($shipping->shipping_type),
            'shipping_type_label' => self::shippingTypeLabel($shipping->shipping_type),
            'wrapping_type' => $shipping->wrapping_type === null ? null : self::normalizeWrappingType($shipping->wrapping_type),
            'wrapping_type_label' => $shipping->wrapping_type === null ? null : self::wrappingTypeLabel($shipping->wrapping_type),
            'shipping_fee' => $shipping->shipping_fee === null ? null : (float) $shipping->shipping_fee,
            'agreed_shipping_price' => $shipping->agreed_shipping_price === null ? null : (float) $shipping->agreed_shipping_price,
            'created_at' => $shipping->created_at,
            'updated_at' => $shipping->updated_at,
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public static function trackingSteps(Cart $cart): array
    {
        $status = self::normalizeOrderStatus($cart->status);
        $placedAt = $cart->placed_at ?? $cart->created_at;

        $steps = [
            ['key' => 'new', 'label' => 'تم استلام الطلب'],
            ['key' => 'processing', 'label' => 'قيد التجهيز'],
            ['key' => 'shipped', 'label' => 'تم الشحن'],
            ['key' => 'completed', 'label' => 'تم التسليم'],
        ];

        if ($status === 'cancelled') {
            $steps[] = ['key' => 'cancelled', 'label' => 'تم إلغاء الطلب'];
        }

        if ($status === 'returned') {
            $steps[] = ['key' => 'returned', 'label' => 'تم إرجاع الطلب'];
        }

        // A refused parcel never reached the customer, so its refusal takes the delivery step's place.
        if ($status === 'refused') {
            $steps[3] = ['key' => 'refused', 'label' => 'رُفض عند الاستلام'];
        }

        $progressMap = [
            'new' => 0,
            'processing' => 1,
            'shipped' => 2,
            'completed' => 3,
            'cancelled' => 1,
            'returned' => 3,
            'refused' => 3,
        ];

        $currentIndex = $progressMap[$status] ?? 0;

        return collect($steps)
            ->values()
            ->map(function (array $step, int $index) use ($currentIndex, $placedAt, $cart, $status): array {
                $state = 'upcoming';

                if ($index < $currentIndex) {
                    $state = 'completed';
                } elseif ($index === $currentIndex) {
                    $state = 'current';
                }

                if (in_array($status, ['cancelled', 'returned'], true) && $step['key'] === $status) {
                    $state = 'current';
                }

                return [
                    'key' => $step['key'],
                    'label' => $step['label'],
                    'state' => $state,
                    // The date the order reached this stage, only for a stage it has reached and
                    // only when it was recorded (#253): never the order's last update.
                    /** @var Carbon|null */
                    'date' => $state === 'upcoming'
                        ? null
                        : ($step['key'] === 'new' ? $placedAt : $cart->getAttribute(Cart::STAGE_DATE_COLUMNS[$step['key']])),
                ];
            })
            ->all();
    }

    private static function normalizeMappedValue(?string $value, array $map, string $default): string
    {
        if ($value === null || trim($value) === '') {
            return $default;
        }

        $normalizedInput = self::normalizeString($value);

        foreach ($map as $normalized => $aliases) {
            if ($normalizedInput === self::normalizeString($normalized)) {
                return $normalized;
            }

            foreach ($aliases as $alias) {
                if ($normalizedInput === self::normalizeString($alias)) {
                    return $normalized;
                }
            }
        }

        return Str::snake($normalizedInput);
    }

    private static function normalizeString(string $value): string
    {
        return Str::of($value)
            ->trim()
            ->lower()
            ->replace(['-', ' '], '_')
            ->__toString();
    }
}
