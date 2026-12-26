<?php

namespace App\Http\Resources\Treasury;

use App\Models\BranchSettlement;
use App\Models\TreasuryMovement;
use App\Support\BusinessDay;
use Illuminate\Http\Request;

/**
 * A cash movement in the statement of a site's home page, with a reference and a sentence in both languages.
 *
 * @mixin TreasuryMovement
 */
class WorkbenchMovementResource extends TreasuryMovementResource
{
    /**
     * @param  BranchSettlement|null  $settlement  of a settlement that this site sent
     * @param  string|null  $managementReference  of a movement with the management treasury
     */
    public function __construct(
        TreasuryMovement $movement,
        private readonly ?BranchSettlement $settlement,
        private readonly ?string $managementReference,
    ) {
        parent::__construct($movement);
    }

    public function toArray(Request $request): array
    {
        $reference = $this->shownReference();
        [$descriptionAr, $descriptionEn] = $this->descriptions($reference);

        return [
            ...parent::toArray($request),
            /** @var string */
            'time' => $this->posted_at?->setTimezone(BusinessDay::timezone())->format('H:i') ?? '',
            'reference' => $reference,
            'description_ar' => $descriptionAr,
            'description_en' => $descriptionEn,
        ];
    }

    private function shownReference(): string
    {
        $type = (string) $this->movement_type;

        return match ($type) {
            'pos_sale' => 'POS-'.$this->source_id,
            'pos_return_refund' => 'POS-RET-'.$this->source_id,
            'store_expense', 'store_expense_reversal' => 'EXP-'.$this->source_id,
            'vendor_invoice_payment' => 'VND-'.$this->source_id,
            'customer_return_refund' => 'RET-'.$this->source_id,
            'branch_settlement_sent', 'branch_settlement_receipt' => $this->settlement?->reference()
                ?? 'BS-'.str_pad((string) $this->source_id, 4, '0', STR_PAD_LEFT),
            default => $this->managementReference ?? strtoupper($type).'-'.$this->source_id,
        };
    }

    /** @return array{string, string} in Arabic and in English */
    private function descriptions(string $reference): array
    {
        $type = (string) $this->movement_type;
        $branch = $this->settlement?->branchStore?->name;

        return match ($type) {
            'pos_sale' => ['فاتورة بيع حضوري مؤكدة', 'Confirmed in-store POS invoice'],
            'pos_return_refund' => ['ردّ بيع الفرع', 'In-store sale refund'],
            'store_expense' => ['مصروف تشغيلي للمتجر', 'Store operating expense'],
            'store_expense_reversal' => ['عكس مصروف المتجر', 'Store expense reversal'],
            'vendor_invoice_payment' => ['دفعة فاتورة مورّد', 'Vendor invoice payment'],
            'customer_return_refund' => ['دفع مرتجع طلب أونلاين', 'Online order return refund'],
            'branch_settlement_sent' => $branch
                ? ["تسديد لـ {$branch} ({$reference})", "Settlement paid to {$branch} ({$reference})"]
                : ["دفعة تسديد مرسلة لفرع ({$reference})", "Settlement dispatched to branch ({$reference})"],
            'branch_settlement_receipt' => ['استلام دفعة تسديد من المتجر الإلكتروني', 'Settlement payment received from Online Store'],
            'opening_cash' => ['رصيد نقدي افتتاحي مسجّل', 'Recorded opening cash entry'],
            'treasury_withdrawal' => ['سحب إلى خزينة الإدارة', 'Withdrawal to Management Treasury'],
            'site_cash_funding' => ['تغذية من خزينة الإدارة', 'Funding from Management Treasury'],
            'treasury_variance_adjustment' => ['تسوية فرق جرد', 'Treasury Variance Adjustment'],
            'treasury_movement_reversal' => ['عكس حركة', 'Movement Reversal'],
            default => ['حركة خزينة نقدية ('.$type.')', 'Cash treasury movement ('.$type.')'],
        };
    }
}
