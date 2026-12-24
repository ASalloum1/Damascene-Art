<?php

namespace App\Support;

use App\Models\Conversation;
use App\Models\SpecialOrder;

/**
 * The follow-up stages of a custom order or wholesale request move with its site conversation
 * (#245, prototype round 4), so the board needs no stage picker:
 *
 * - the admin writes to the customer about a «جديد» or «قيد المعالجة» request: «تم الرد»;
 * - the customer answers a request at «تم الرد»: «بانتظار التسعير» (the turn is ours again,
 *   and the next step is a price).
 *
 * Only forward: any other stage stays as it is. A price sent to the customer
 * («أرسل السعر للعميل») sets «بانتظار موافقة العميل» itself (SpecialRequestQuoteService).
 * Runs inside the message's transaction, so the message and the stage commit together.
 */
final class SpecialRequestFollowUp
{
    private const AFTER_ADMIN_MESSAGE = ['new' => 'replied', 'in_progress' => 'replied'];

    private const AFTER_CUSTOMER_MESSAGE = ['replied' => 'awaiting_quote'];

    /**
     * Lock order: the request (special_orders), then its conversation. The quote holds the
     * request while it writes in the conversation, so each message path locks the request
     * first too; the opposite order lets a reply and a quote deadlock on PostgreSQL.
     * Call it in the message's transaction, before the conversation's lockForUpdate.
     */
    public static function lockLinkedRequest(?string $linkedType, int|string|null $linkedId): void
    {
        if ($linkedType === 'special_order' && $linkedId) {
            SpecialOrder::query()->lockForUpdate()->find($linkedId);
        }
    }

    public static function afterStaffMessage(Conversation $conversation): void
    {
        self::move($conversation, self::AFTER_ADMIN_MESSAGE);
    }

    public static function afterCustomerMessage(Conversation $conversation): void
    {
        self::move($conversation, self::AFTER_CUSTOMER_MESSAGE);
    }

    /** @param  array<string, string>  $moves  current stage => next stage */
    private static function move(Conversation $conversation, array $moves): void
    {
        if ($conversation->linked_type !== 'special_order' || ! $conversation->linked_id) {
            return;
        }
        $order = SpecialOrder::query()->lockForUpdate()->find($conversation->linked_id);
        $next = $order ? ($moves[SpecialOrderStatus::normalize($order->status)] ?? null) : null;
        if ($next !== null) {
            $order->forceFill(['status' => $next])->save();
        }
    }
}
