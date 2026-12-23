<?php

namespace App\Mail;

use App\Models\Cart;
use Illuminate\Queue\Attributes\WithoutRelations;

/**
 * An email about one online order. It goes to the customer's address of now, in the language saved
 * with the order. Nothing else sells through a Cart: special and wholesale requests and branch
 * sales have their own tables, so they never send one of these.
 */
abstract class OrderMail extends StoreMail
{
    /** Protected, so that views get only what content() gives them. */
    public function __construct(#[WithoutRelations] protected Cart $order)
    {
        $this->to($order->customer->user->email)->locale($order->language);
    }

    public function record(): string
    {
        return "order {$this->order->id}";
    }
}
