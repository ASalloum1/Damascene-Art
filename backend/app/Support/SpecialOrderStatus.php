<?php

namespace App\Support;

/**
 * The stages of a special order (spec #245, prototype #244 at 59788eac,
 * requestsModel.js). Before the decision: the follow-up stages. After it: the
 * online-order names the admin steps through, or an end.
 */
final class SpecialOrderStatus
{
    /** Follow-up stages before the decision, in board order. */
    public const OPEN = ['new', 'in_progress', 'replied', 'awaiting_quote', 'awaiting_customer'];

    /** After acceptance at the agreed price, in order. */
    public const EXECUTION = ['processing', 'shipped', 'completed'];

    /**
     * Ends other than delivery. «مغلق» (closed): the inquiry ended, or the customer chose
     * not to continue, before acceptance. «مرفوض» (rejected): the store declined the order.
     * «ملغى» (cancelled): an accepted order stopped.
     */
    public const ENDED = ['closed', 'rejected', 'cancelled'];

    public static function all(): array
    {
        return [...self::OPEN, ...self::EXECUTION, ...self::ENDED];
    }

    /** A stored value as a known stage: legacy «مغلق» reads as closed, anything unknown as new. */
    public static function normalize(?string $status): string
    {
        $status = strtolower(trim((string) $status));

        return match (true) {
            in_array($status, self::all(), true) => $status,
            $status === 'مغلق' => 'closed',
            default => 'new',
        };
    }

    public static function isOpen(?string $status): bool
    {
        return in_array(self::normalize($status), self::OPEN, true);
    }

    /**
     * The one execution step after this stage: «قيد التجهيز» → «تم الشحن» → «تم التسليم».
     * Null when the request is not being executed (open, delivered, or ended).
     */
    public static function nextExecutionStep(?string $status): ?string
    {
        return match (self::normalize($status)) {
            'processing' => 'shipped',
            'shipped' => 'completed',
            default => null,
        };
    }

    /**
     * What the customer sees: «بانتظار الموافقة» (pending) through every stage
     * before the decision, then the stage itself.
     */
    public static function forCustomer(?string $status): string
    {
        $status = self::normalize($status);

        return in_array($status, self::OPEN, true) ? 'pending' : $status;
    }
}
