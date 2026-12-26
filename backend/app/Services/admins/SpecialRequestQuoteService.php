<?php

namespace App\Services\admins;

use App\Exceptions\SpecialOrderTransitionRefused;
use App\Models\SpecialOrder;
use App\Models\User;
use App\Services\messaging\SupportConversationService;
use App\Support\SpecialOrderStatus;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * «أرسل السعر للعميل» (#245, prototype round 4): the admin sends the customer a price for
 * a request before the decision. In one transaction, the price is posted in the request's
 * site conversation (#262), which starts when there is none or the last one was closed;
 * the quote is stored with when and by whom; and the request moves to «بانتظار موافقة العميل».
 * A new price on a request already awaiting the customer replaces the quote.
 */
class SpecialRequestQuoteService
{
    public function __construct(private readonly SupportConversationService $conversations) {}

    public function send(SpecialOrder $order, float $price, ?string $message, User $admin): SpecialOrder
    {
        return DB::transaction(function () use ($order, $price, $message, $admin): SpecialOrder {
            $fresh = SpecialOrder::query()->with('customer.user')->lockForUpdate()->findOrFail($order->id);
            if (! SpecialOrderStatus::isOpen($fresh->status)) {
                throw new SpecialOrderTransitionRefused(SpecialOrderTransitionRefused::REQUEST_DECIDED);
            }
            $customerUserId = $fresh->customer?->user?->id;
            if ($customerUserId === null) {
                throw new HttpException(422, 'This request has no customer account to message.');
            }

            $body = trim((string) $message) !== '' ? trim((string) $message) : self::defaultMessage($fresh, $price);
            $linked = $this->conversations->conversationsLinkedTo($admin, 'special_order', [$fresh->id])[$fresh->id] ?? null;
            if ($linked !== null && $linked['status'] !== 'closed') {
                $this->conversations->sendMessageByStaff($admin, $linked['id'], $body, null);
            } else {
                $this->conversations->startByStaff($admin, [
                    'customer_user_id' => $customerUserId,
                    'linked_type' => 'special_order',
                    'linked_id' => $fresh->id,
                    'body' => $body,
                ]);
            }

            // After the message: its own follow-up rule may have moved the stage first.
            $fresh->forceFill([
                'status' => 'awaiting_customer',
                'is_read' => true,
                'quoted_price' => $price,
                'quoted_at' => now(),
                'quoted_by' => $admin->id,
            ])->save();

            return $fresh;
        }, attempts: 3);
    }

    /**
     * The message when the admin leaves it empty, in Arabic, the storefront's first language:
     * «السعر المقترح لطلبك المخصص #12: $450. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.»
     * The board's dialog fills the same sentence in for the admin to edit.
     */
    public static function defaultMessage(SpecialOrder $order, float $price): string
    {
        // The sentence's own wording of SpecialOrder::label.
        $reference = [
            SpecialOrder::KIND_RESTORATION => 'طلب الترميم',
            SpecialOrder::TYPE_WHOLESALE => 'طلب الجملة',
            SpecialOrder::TYPE_CUSTOM => 'طلبك المخصص',
        ][$order->kind()];
        $amount = number_format($price, floor($price) === $price ? 0 : 2, '.', ',');

        return "السعر المقترح ل{$reference} #{$order->id}: \${$amount}. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.";
    }
}
