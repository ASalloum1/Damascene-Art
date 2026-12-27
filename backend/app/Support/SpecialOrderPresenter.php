<?php

namespace App\Support;

use App\Models\SpecialOrder;
use App\Models\SpecialOrderLine;
use App\Services\restorations\RestorationRequestPictures;
use Illuminate\Support\Arr;

/**
 * The API shape of a special order (spec #245). The customer's view leaves out
 * the staff-only fields; the admin's adds the customer's contact details.
 * Every route returning a special order goes through here.
 */
final class SpecialOrderPresenter
{
    public const RELATIONS = ['customer.user', 'lines.product', 'decidedBy', 'cancelledBy', 'collectedBy', 'quotedBy'];

    /**
     * The customer's view. Of the admin's notes it carries only the reason a request was
     * rejected (owner, 12 Dec 2026, 69); never the closing note, the cancellation reason
     * or the reply. Nor the internal stage (`status`): the customer reads `customer_status`,
     * «بانتظار الموافقة» in every follow-up stage.
     *
     * @return array<string, mixed>
     */
    public static function forCustomer(SpecialOrder $order): array
    {
        $rejected = SpecialOrderStatus::normalize($order->status) === 'rejected';

        return [
            ...Arr::except(self::base($order, '/api/customers/special-orders/'), ['status']),
            'stage_dates' => [
                'processing' => $order->agreed_price !== null ? $order->decided_at?->toISOString() : null,
                'shipped' => $order->shipped_at?->toISOString(),
                'completed' => $order->collected_at?->toISOString(),
            ],
            'rejection_reason' => $rejected ? $order->decision_reason : null,
        ];
    }

    /**
     * @param  array<string, mixed>|null  $conversation  the site conversation about it (#262):
     *                                                   SupportConversationService::conversationsLinkedTo
     * @return array<string, mixed>
     */
    public static function forAdmin(SpecialOrder $order, ?array $conversation = null): array
    {
        $user = $order->customer?->user;

        return [
            ...self::base($order, '/api/admin/special-requests/'),
            'unread' => ! $order->is_read,
            'reply' => $order->reply,
            'support_conversation' => $conversation,
            'customer' => [
                'id' => $order->customer_id,
                'user_id' => $user?->id,
                'name' => ApiPresenter::fullName($user?->first_name, $user?->last_name),
                'email' => $user?->email,
                'phone' => $user?->phone,
            ],
            'decision' => self::decision($order),
            'cancellation' => self::cancellation($order),
            'collection' => self::collection($order),
            'quote' => self::quote($order),
        ];
    }

    /**
     * @param  string  $address  where this reader finds the request's private pictures
     * @return array<string, mixed>
     */
    private static function base(SpecialOrder $order, string $address): array
    {
        $lines = $order->lines;
        $legacy = $lines->isEmpty() && ! $order->isRestoration();

        return [
            'id' => $order->id,
            'type' => $order->type ?: SpecialOrder::TYPE_CUSTOM,
            'status' => SpecialOrderStatus::normalize($order->status),
            'customer_status' => SpecialOrderStatus::forCustomer($order->status),
            'items' => $legacy ? self::legacyItems($order) : $lines->map(fn (SpecialOrderLine $line): array => self::line($line))->values()->all(),
            'budget' => self::amount($order->pudget),
            // Wholesale only (#259): whether the budget is for the whole order or per product.
            'budget_basis' => $order->budget_basis,
            ...self::wholesale($order),
            'agreed_price' => self::amount($order->agreed_price),
            'photo_url' => $order->photo ? self::storageUrl($order->photo) : null,
            'restoration' => self::restoration($order, $address.$order->id.'/pictures/'),
            // Rows sent with the single-field form before #258.
            'legacy' => $legacy && ($order->category || $order->variants)
                ? ['category' => $order->category, 'variants' => $order->variants]
                : null,
            'created_at' => $order->created_at?->toISOString(),
            'updated_at' => $order->updated_at?->toISOString(),
        ];
    }

    /**
     * A wholesale request's organization, contact, delivery, extras and note (#259, 58); null on a custom
     * order. The contact's name is the account's: the form asks only for a phone.
     *
     * @return array<string, mixed>
     *
     * @scramble-return array{
     *     organization: array{name: string|null, type: string|null}|null, contact: array{name: string, phone: string|null}|null,
     *     delivery: array{date: string|null, city: string|null}|null, customizations: list<string>, notes: string|null,
     * }
     */
    private static function wholesale(SpecialOrder $order): array
    {
        if ($order->type !== SpecialOrder::TYPE_WHOLESALE) {
            return ['organization' => null, 'contact' => null, 'delivery' => null, 'customizations' => [], 'notes' => null];
        }
        $user = $order->customer?->user;

        return [
            'organization' => ['name' => $order->organization_name, 'type' => $order->organization_type],
            'contact' => [
                'name' => ApiPresenter::fullName($user?->first_name, $user?->last_name),
                'phone' => $order->contact_phone,
            ],
            // A plain date: the board counts the days to it.
            'delivery' => ['date' => $order->delivery_date?->format('Y-m-d'), 'city' => $order->delivery_city],
            'customizations' => $order->customizations ?? [],
            // The note of «أخرى» under «ملاحظات على الطلب»; the board shows it as «ملاحظات العميل».
            'notes' => $order->notes,
        ];
    }

    /**
     * «طلب ترميم»: the customer's note and the pictures instead of products (#415); null on any other request.
     *
     * @return array<string, mixed>|null
     *
     * @scramble-return array{note: string|null, pictures: list<array{kind: string, url: string}>, has_proposal: bool}|null
     */
    private static function restoration(SpecialOrder $order, string $address): ?array
    {
        if (! $order->isRestoration()) {
            return null;
        }

        return [
            'note' => $order->notes,
            // Only those that exist. A customer who could not paint the damage sends the original alone.
            'pictures' => array_map(fn (string $kind): array => ['kind' => $kind, 'url' => $address.$kind], $order->pictures),
            // False when the engine drew no restored box, or was never asked.
            'has_proposal' => in_array(RestorationRequestPictures::PROPOSAL, $order->pictures, true),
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
                // The name for the English interface, or null for the saved name (ADR 0038).
                'english_name' => $product->english_name,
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

    /**
     * The last price sent to the customer («أرسل السعر للعميل», #245 round 4); the accept
     * dialog starts from it. Admin only. Null until a price is sent.
     *
     * @return array<string, mixed>|null
     */
    private static function quote(SpecialOrder $order): ?array
    {
        if ($order->quoted_at === null) {
            return null;
        }

        return [
            'price' => self::amount($order->quoted_price),
            'at' => $order->quoted_at->toISOString(),
            'by' => $order->quotedBy ? ApiPresenter::fullName($order->quotedBy->first_name, $order->quotedBy->last_name) : null,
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
