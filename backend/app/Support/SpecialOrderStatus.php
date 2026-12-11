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

    /** Ends other than delivery. */
    public const ENDED = ['rejected', 'cancelled'];

    public static function all(): array
    {
        return [...self::OPEN, ...self::EXECUTION, ...self::ENDED];
    }

    /** A stored value as a known stage: legacy «مغلق» reads as rejected, anything unknown as new. */
    public static function normalize(?string $status): string
    {
        $status = strtolower(trim((string) $status));

        return match (true) {
            in_array($status, self::all(), true) => $status,
            in_array($status, ['closed', 'مغلق'], true) => 'rejected',
            default => 'new',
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
