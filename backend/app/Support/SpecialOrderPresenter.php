<?php

namespace App\Support;

use App\Models\SpecialOrder;
use App\Models\SpecialOrderLine;

/**
 * The API shape of a special order (spec #245). The customer's view leaves out
 * the staff-only fields; the admin's adds the customer's contact details.
 * Every route returning a special order goes through here.
 */
final class SpecialOrderPresenter
{
    public const RELATIONS = ['customer.user', 'lines.product', 'decidedBy', 'cancelledBy', 'collectedBy'];

    /** @return array<string, mixed> */
    public static function forCustomer(SpecialOrder $order): array
    {
        return self::base($order);
    }

    /** @return array<string, mixed> */
    public static function forAdmin(SpecialOrder $order): array
    {
        $user = $order->customer?->user;

        return [
            ...self::base($order),
            'unread' => ! $order->is_read,
            'reply' => $order->reply,
            'customer' => [
                'id' => $order->customer_id,
                'name' => ApiPresenter::fullName($user?->first_name, $user?->last_name),
                'email' => $user?->email,
                'phone' => $user?->phone,
            ],
            'decision' => self::decision($order),
            'cancellation' => self::cancellation($order),
            'collection' => self::collection($order),
        ];
    }

    /** @return array<string, mixed> */
    private static function base(SpecialOrder $order): array
    {
        $lines = $order->lines;
        $legacy = $lines->isEmpty();

        return [
            'id' => $order->id,
            'type' => $order->type ?: SpecialOrder::TYPE_CUSTOM,
            'status' => SpecialOrderStatus::normalize($order->status),
            'customer_status' => SpecialOrderStatus::forCustomer($order->status),
            'items' => $legacy ? self::legacyItems($order) : $lines->map(fn (SpecialOrderLine $line): array => self::line($line))->values()->all(),
            'budget' => self::amount($order->pudget),
            'agreed_price' => self::amount($order->agreed_price),
            'photo_url' => $order->photo ? self::storageUrl($order->photo) : null,
            // Rows sent with the single-field form before #258.
            'legacy' => $legacy && ($order->category || $order->variants)
                ? ['category' => $order->category, 'variants' => $order->variants]
                : null,
            'created_at' => $order->created_at?->toISOString(),
            'updated_at' => $order->updated_at?->toISOString(),
        ];
    }

    /** @return array<string, mixed> */
    private static function line(SpecialOrderLine $line): array
    {
        $product = $line->product;

        return [
            'position' => $line->position,
            'product' => $product ? [
                'id' => $product->id,
                'name' => $product->name,
                'image_url' => $product->image ? self::storageUrl($product->image) : null,
            ] : null,
            // The name at sending time: set while the product exists, kept after it is deleted.
            'product_name' => $line->product_name,
            'quantity' => $line->quantity,
            'description' => $line->description,
        ];
    }

    /**
     * A legacy row as one «أخرى» line: its description, or its category when it has none.
     *
     * @return array<int, array<string, mixed>>
     */
    private static function legacyItems(SpecialOrder $order): array
    {
        $description = trim((string) ($order->description ?: $order->category));

        return [[
            'position' => 1,
            'product' => null,
            'product_name' => null,
            'quantity' => 1,
            'description' => $description !== '' ? $description : null,
        ]];
    }

    /** @return array<string, mixed>|null */
    private static function decision(SpecialOrder $order): ?array
    {
        $status = SpecialOrderStatus::normalize($order->status);
        // A request ends before acceptance as rejected («مرفوض») or closed («مغلق»); either
        // may predate #258 and have no date. Any other decided request was accepted.
        $ended = in_array($status, ['rejected', 'closed'], true);
        if (! $order->decided_at && ! $ended) {
            return null;
        }

        return [
            'kind' => $ended ? $status : 'accepted',
            'at' => $order->decided_at?->toISOString(),
            'price' => self::amount($order->agreed_price),
            'reason' => $order->decision_reason,
            'by' => $order->decidedBy ? ApiPresenter::fullName($order->decidedBy->first_name, $order->decidedBy->last_name) : null,
        ];
    }

    /**
     * An accepted request stopped before delivery («ملغي», #260). Its decision stays accepted.
     *
     * @return array<string, mixed>|null
     */
    private static function cancellation(SpecialOrder $order): ?array
    {
        if (SpecialOrderStatus::normalize($order->status) !== 'cancelled') {
            return null;
        }

        return [
            'at' => $order->cancelled_at?->toISOString(),
            'reason' => $order->cancellation_reason,
            'by' => $order->cancelledBy ? ApiPresenter::fullName($order->cancelledBy->first_name, $order->cancelledBy->last_name) : null,
        ];
    }

    /**
     * The amount actually collected, recorded at «تم التسليم» (#263). Null before delivery.
     *
     * @return array<string, mixed>|null
     */
    private static function collection(SpecialOrder $order): ?array
    {
        if ($order->collected_at === null) {
            return null;
        }

        return [
            'amount' => self::amount($order->collected_amount),
            'at' => $order->collected_at->toISOString(),
            'by' => $order->collectedBy ? ApiPresenter::fullName($order->collectedBy->first_name, $order->collectedBy->last_name) : null,
        ];
    }

    private static function amount(mixed $value): int|float|null
    {
        if ($value === null || $value === '') {
            return null;
        }
        $number = (float) $value;

        return floor($number) === $number ? (int) $number : $number;
    }

    /** A public-disk path as a same-origin URL; an absolute URL stays as it is. */
    private static function storageUrl(string $value): string
    {
        if (preg_match('/^[a-z][a-z0-9+.-]*:/i', $value) === 1) {
            return $value;
        }

        return '/storage/'.ltrim(ProductImagePath::resolveStoragePath($value), '/');
    }
}
