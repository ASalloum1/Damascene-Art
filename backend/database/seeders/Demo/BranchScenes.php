<?php

namespace Database\Seeders\Demo;

use App\Models\InStoreSale;
use App\Models\InStoreSaleReturn;
use App\Services\backoffice\ExpensesVendorsService;
use App\Services\backoffice\ProductRequestService;
use App\Services\backoffice\RestockReviewService;
use Carbon\CarbonImmutable;
use Closure;

/** What the branches and the office wrote down today, and their papers and requests that still wait for somebody. */
final readonly class BranchScenes
{
    public function __construct(private ShopFloor $floor, private Returns $returns, private Management $management, private BranchPapers $papers) {}

    public function plan(): void
    {
        $this->planRequests();
        $this->planInvoices();
        $this->planPapersOfToday();
        $paying = $this->floor->openOn(0, 'salihiyah');
        $this->floor->atPlace($paying, 0, 0.6, fn () => $this->returnLatestSale($paying, $this->floor->calendar->today));
        // Later than the last sale of the day, so the sale is still there to come back.
        $open = $this->floor->openOn(0, 'hamidiyah');
        $this->floor->atPlace($open, 0, 0.99, fn () => $this->returnLatestSale($open, $this->floor->calendar->now, confirm: false));
    }

    private function planRequests(): void
    {
        $requests = app(ProductRequestService::class);
        $this->floor->atPlace('salihiyah', 9, 0.5, function () use ($requests): void {
            $line = $requests->submitRestock($this->floor->keeperOf('salihiyah'), $this->floor->place('salihiyah'), [['product_id' => $this->floor->productId('star-circle-box'), 'quantity' => 10]])['lines'][0]['id'];
            app(RestockReviewService::class)->transition($this->floor->admin(), $line, 'awaiting_purchase', "demo-purchase-{$line}");
        });
        $branch = $this->floor->openOn(0, 'bab-sharqi');
        $this->floor->atPlace($branch, 0, 0.3, fn () => $requests->submitRestock($this->floor->keeperOf($branch), $this->floor->place($branch), [
            ['product_id' => $this->floor->productId('backgammon'), 'quantity' => 6],
            ['product_id' => $this->floor->productId('star-circle-box'), 'quantity' => null],
        ]));
    }

    /** One invoice waits for the workshop, and one for the rest of its money. */
    private function planInvoices(): void
    {
        $papers = app(ExpensesVendorsService::class);
        $this->invoice('salihiyah', 8, 'ورشة بردى للقيشاني', 360, '6 فازات، منها واحدة مكسورة.', fn (int $invoice) => $this->floor->atPlace('salihiyah', 6, 0.4, fn () => $papers->updateInvoiceStatus($this->floor->place('salihiyah'), $invoice, $this->floor->keeperOf('salihiyah'), [
            'status' => 'on_hold', 'hold_reason' => 'ننتظر من الورشة بديلاً عن الفازة المكسورة.',
        ])));
        [$vendor, $received, , $most] = $this->papers->nextVendor('bab-sharqi', ShopCalendar::FULL_MONTHS + 1);
        $this->invoice('bab-sharqi', 5, $vendor, max(140, $most), $received, fn (int $invoice) => $this->floor->atPlace('bab-sharqi', 3, 0.6, fn () => $papers->createVendorPayment($this->floor->place('bab-sharqi'), $invoice, $this->floor->keeperOf('bab-sharqi'), [
            'request_key' => (new Dice('first part of the open invoice'))->uuid(), 'amount' => '80',
        ])));
    }

    private function planPapersOfToday(): void
    {
        $papers = app(ExpensesVendorsService::class);
        $branch = $this->floor->openOn(0, 'salihiyah');
        [$vendor, $received, , $most] = $this->papers->nextVendor($branch, ShopCalendar::FULL_MONTHS + 1, 1);
        $this->invoice($branch, 0, $vendor, max(90, $most), $received, fn (int $invoice) => $this->floor->atPlace($branch, 0, 0.5, function () use ($papers, $branch, $invoice): void {
            $this->management->cover($branch, 50_00, 'لدفعة أولى من فاتورة تاجر.');
            $papers->createVendorPayment($this->floor->place($branch), $invoice, $this->floor->keeperOf($branch), ['request_key' => (new Dice('first part of the invoice of today'))->uuid(), 'amount' => '50']);
        }));
        $branch = $this->floor->openOn(0, 'hamidiyah');
        $this->floor->atPlace($branch, 0, 0.35, function () use ($papers, $branch): void {
            $this->management->cover($branch, 12_00, 'لمصاريف الفرع.');
            $papers->createExpense($this->floor->place($branch), $this->floor->keeperOf($branch), [
                'request_key' => (new Dice('expense of today'))->uuid(), 'category' => 'staff', 'description' => 'ماء وقهوة لزوار الفرع', 'amount' => '12',
            ]);
        });
        $this->floor->onDay(0, 0.45, fn () => $this->management->spend('general_admin', 28_00, 'فاتورة هاتف الإدارة.', (new Dice('spending of today'))->uuid()));
    }

    /** @param Closure(int): void $next plans what follows for the invoice it gets */
    private function invoice(string $branch, int $daysAgo, string $workshop, int $total, string $received, Closure $next): void
    {
        $this->floor->atPlace($branch, $daysAgo, 0.2, fn () => $next(app(ExpensesVendorsService::class)->createVendorInvoice($this->floor->place($branch), $this->floor->keeperOf($branch), [
            'request_key' => (new Dice("invoice of {$workshop}"))->uuid(), 'vendor_name' => $workshop, 'total_amount' => (string) $total, 'received_note' => $received,
        ])['invoice']['id']));
    }

    /** A piece of the branch's latest sale before this moment comes back, and the branch pays or leaves its paper open. */
    private function returnLatestSale(string $branch, CarbonImmutable $before, bool $confirm = true): void
    {
        $sale = InStoreSale::query()->where('store_id', $this->floor->place($branch)->id)->where('confirmed_at', '<', $before->utc())
            ->whereNotIn('id', InStoreSaleReturn::query()->select('in_store_sale_id'))->latest('confirmed_at')->latest('id')->value('id');
        if ($sale !== null) {
            $this->returns->takeBackSale($branch, $sale, 'sellable', $confirm);
        }
    }
}
