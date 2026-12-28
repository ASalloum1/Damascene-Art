<?php

namespace App\Support;

use App\Models\SystemNotification;

/**
 * Every sentence a staff notification can say. The row keeps the Arabic text; `translation` keeps
 * the kind and the values in it, and the English screen writes its own sentence from them
 * (frontend/shared/staffNotificationText.mjs). That file's test reads this one, so a kind or a value
 * without an English sentence fails there. Write a row only through SystemNotification::record().
 */
enum StaffNotificationKind: string
{
    case NewOrder = 'new_order';
    case FulfillmentTask = 'fulfillment_task';
    case OrderShortage = 'order_shortage';
    case RefusedParcel = 'refused_parcel';
    case ProductRequest = 'product_request';
    case ContactMessage = 'contact_message';
    case SpecialRequest = 'special_request';
    case LowStock = 'low_stock';
    case SettlementSent = 'settlement_sent';
    case SettlementReceived = 'settlement_received';
    case SettlementShort = 'settlement_short';
    case TransferShipped = 'transfer_shipped';
    case TransferReceived = 'transfer_received';
    case TransferReceivedShort = 'transfer_received_short';
    case TransferShort = 'transfer_short';
    case TransferNeverLeft = 'transfer_never_left';
    case TransferFoundReported = 'transfer_found_reported';
    case TransferFoundToApprove = 'transfer_found_to_approve';
    case TransferResolved = 'transfer_resolved';
    case TransferNeverLeftResolved = 'transfer_never_left_resolved';
    case TransferCancelled = 'transfer_cancelled';
    case CashCountVariance = 'cash_count_variance';
    case VarianceAdjustment = 'variance_adjustment';
    case TreasuryReversal = 'treasury_reversal';
    case TreasuryWithdrawal = 'treasury_withdrawal';
    case TreasuryFunding = 'treasury_funding';
    case SupportMessage = 'support_message';
    case InternalMessage = 'internal_message';

    /**
     * The values its sentence needs. Amounts are decimal strings, which the screen formats. A value is
     * null when the record has none, such as a customer without a name.
     *
     * @return list<string>
     */
    public function values(): array
    {
        return match ($this) {
            self::NewOrder => ['order_number', 'customer', 'amount'],
            self::FulfillmentTask => ['order_number', 'with_order'],
            self::OrderShortage => ['order_number', 'source', 'product', 'quantity'],
            self::RefusedParcel => ['order_number'],
            self::ProductRequest => ['type', 'branch', 'products'],
            self::ContactMessage => ['subject', 'customer'],
            self::SpecialRequest => ['type', 'number', 'customer', 'organization'],
            self::LowStock => ['product', 'quantity'],
            self::SettlementSent => ['reference', 'amount', 'branch'],
            self::SettlementReceived => ['reference', 'amount', 'branch', 'recipient'],
            self::SettlementShort => ['reference', 'branch', 'sent', 'received', 'missing'],
            self::TransferShipped => ['title', 'reference', 'product', 'quantity'],
            self::TransferReceived => ['title', 'reference', 'product', 'received', 'quantity'],
            self::TransferReceivedShort => ['title', 'reference', 'product', 'received', 'remaining'],
            self::TransferShort => ['title', 'reference', 'product', 'quantity', 'received', 'remaining'],
            self::TransferNeverLeft => ['title', 'reference', 'product', 'sender', 'remaining', 'order_number'],
            self::TransferFoundReported => ['title', 'reference', 'product', 'found'],
            self::TransferFoundToApprove => ['title', 'reference', 'product', 'found', 'sender', 'order_number'],
            self::TransferResolved => ['title', 'reference', 'quantity', 'received'],
            self::TransferNeverLeftResolved => ['title', 'reference', 'product', 'found', 'lost', 'order_number'],
            self::TransferCancelled => ['title', 'reference', 'product', 'quantity'],
            self::CashCountVariance => ['count', 'amount', 'site'],
            self::VarianceAdjustment => ['actor', 'reference', 'site', 'amount', 'balance', 'reason'],
            self::TreasuryReversal => ['actor', 'reference', 'original_reference', 'site', 'amount', 'balance', 'reason'],
            self::TreasuryWithdrawal, self::TreasuryFunding => ['actor', 'reference', 'site', 'amount', 'balance', 'note'],
            self::SupportMessage => ['event', 'customer', 'preview'],
            self::InternalMessage => ['sender', 'preview'],
        };
    }

    /**
     * What the row's `translation` column keeps.
     *
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     *
     * @see SystemNotification::record()
     */
    public function translation(array $values): array
    {
        $given = array_keys($values);
        $needed = $this->values();
        if (array_diff($given, $needed) !== [] || array_diff($needed, $given) !== []) {
            throw new \LogicException("A {$this->value} notification needs these values: ".implode(', ', $needed).'.');
        }

        return ['key' => $this->value, ...$values];
    }
}
