<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin Cart */
class OrderTransactionResource extends ApiResource
{
    public function __construct(Cart $order, private readonly float $merchandiseTotal)
    {
        parent::__construct($order);
    }

    public function toArray(Request $request): array
    {
        $status = ApiPresenter::normalizeOrderStatus($this->status);
        $type = in_array($status, ['cancelled', 'returned'], true) ? 'استرداد' : 'دفعة';
        $transactionStatus = match ($status) {
            'completed', 'shipped' => 'مكتملة',
            'cancelled', 'returned' => 'فاشلة',
            default => 'معلقة',
        };

        return [
            'id' => $this->id,
            'transaction_number' => 'TXN-'.str_pad((string) $this->id, 6, '0', STR_PAD_LEFT),
            'type' => $type,
            'amount' => round($this->merchandiseTotal, 2),
            'payment_method' => ApiPresenter::paymentMethodLabel($this->payment_method),
            'order_id' => $this->id,
            'customer' => ApiPresenter::fullName($this->customer?->user?->first_name, $this->customer?->user?->last_name),
            /** @var string|null */
            'store' => $this->productCarts->first()?->product_snapshot['store']['name'] ?? null,
            'date' => $this->placed_at ?? $this->created_at,
            'status' => $transactionStatus,
        ];
    }
}
