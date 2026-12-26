<?php

namespace App\Http\Resources\Expenses;

use App\Http\Resources\ApiResource;
use App\Models\Vendor;
use App\Models\VendorInvoice;
use App\Models\VendorInvoicePayment;
use App\Support\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/** @mixin Vendor */
class VendorLedgerResource extends ApiResource
{
    /** @param Collection<int, VendorInvoice> $invoices the vendor's invoices that the page shows */
    public function __construct(Vendor $vendor, private readonly Collection $invoices)
    {
        parent::__construct($vendor);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'invoice_count' => $this->invoices->count(),
            'outstanding_amount' => Money::dollars($this->invoices->sum(fn (VendorInvoice $invoice): int => $invoice->remainingCents())),
            'paid_amount' => Money::dollars($this->invoices->sum(fn (VendorInvoice $invoice): int => $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => Money::nearestCents($payment->amount)))),
            /** @var list<int> */
            'store_ids' => $this->invoices->pluck('store_id')->unique()->values()->all(),
        ];
    }
}
