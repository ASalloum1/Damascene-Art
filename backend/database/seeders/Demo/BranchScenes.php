<?php

namespace Database\Seeders\Demo;

use App\Models\InStoreSale;
use App\Models\InStoreSaleReturn;
use App\Services\backoffice\ExpensesVendorsService;
use App\Services\backoffice\ProductRequestService;
use App\Services\backoffice\RestockReviewService;
use App\Services\inventory\StockTransferService;
use App\Services\returns\DamagedInventoryService;
use Closure;

/** What the branches and the admin must still deal with today, and the small accidents of the past months. */
final readonly class BranchScenes
{
    /** A piece leaves the shelf for damage only when others stay on it. */
    private const LEAST_ON_SHELF = 4;

    public function __construct(private ShopFloor $floor, private Returns $returns) {}

    public function plan(): void
    {
        $this->planTransfers();
        $this->planRequests();
        $this->planDamage();
        $this->planInvoices();
        // Later than the last sale of the day, so the sale is still there to come back.
        $branch = $this->floor->openOn(0, 'hamidiyah');
        $this->floor->atPlace($branch, 0, 0.99, fn () => $this->startReturnOfSale($branch));
    }

    private function planTransfers(): void
    {
        // An old one lost a piece, and the admin closed it.
        $this->transfer('salihiyah', 'hamidiyah', 'jewellery-box', 3, 31, function (int $transfer): void {
            $this->floor->atPlace('hamidiyah', 29, 0.2, fn () => $this->receive('hamidiyah', $transfer, 2));
            $this->floor->onDay(26, 0.5, fn () => app(StockTransferService::class)->resolveLost($this->floor->admin(), $transfer, 1, 'لم نجدها في السيارة ولا في الفرعين.', "demo-lost-{$transfer}"));
        });
        // Four were sent and three arrived, and nobody has found the fourth.
        $this->transfer('hamidiyah', 'bab-sharqi', 'oval-tray', 4, 5, fn (int $transfer) => $this->floor->atPlace('bab-sharqi', 3, 0.2, fn () => $this->receive('bab-sharqi', $transfer, 3)));
        $this->transfer('salihiyah', 'hamidiyah', 'hand-mirror', 3, 1, fn () => null);

        $branch = $this->floor->openOn(0, 'hamidiyah');
        $this->floor->atPlace($branch, 0, 0.5, fn () => $this->askToSend($branch, $branch === 'salihiyah' ? 'hamidiyah' : 'salihiyah', 'crown-vase', 2));
    }

    /** @param Closure(int): void $next plans what follows the shipping of the transfer it gets */
    private function transfer(string $from, string $to, string $product, int $quantity, int $daysAgo, Closure $next): void
    {
        $this->floor->atPlace($from, $daysAgo, 0.4, function () use ($from, $to, $product, $quantity, $next): void {
            $transfer = $this->askToSend($from, $to, $product, $quantity);
            app(StockTransferService::class)->ship($this->floor->keeperOf($from), $transfer, "demo-ship-{$transfer}");
            $next($transfer);
        });
    }

    private function askToSend(string $from, string $to, string $product, int $quantity): int
    {
        return app(StockTransferService::class)->createForManager($this->floor->keeperOf($from), [
            'to_store_id' => $this->floor->place($to)->id, 'product_id' => $this->floor->productId($product), 'quantity' => $quantity,
        ])['id'];
    }

    private function receive(string $branch, int $transfer, int $quantity): void
    {
        app(StockTransferService::class)->receive($this->floor->keeperOf($branch), $transfer, $quantity, "demo-receive-{$transfer}");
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

        $this->floor->atPlace('hamidiyah', 36, 0.5, function () use ($requests): void {
            $change = $requests->submit($this->floor->keeperOf('hamidiyah'), $this->floor->place('hamidiyah'), $this->change('octagon-box', ['price' => 125]));
            $requests->review($this->floor->admin(), $change['id'], ['decision' => 'reject', 'rejection_reason' => 'السعر الحالي يغطي كلفة الورشة فقط، نبقيه كما هو.']);
        });
        $this->floor->atPlace('salihiyah', 1, 0.6, fn () => $requests->submit($this->floor->keeperOf('salihiyah'), $this->floor->place('salihiyah'), $this->change('handle-bag', ['price' => 205])));
    }

    /**
     * @param  array<string, mixed>  $new
     * @return array<string, mixed>
     */
    private function change(string $product, array $new): array
    {
        $entry = $this->floor->plan->products[$product];

        return ['type' => 'modification', 'product_id' => $this->floor->productId($product), 'name' => $entry['name'], 'details' => $entry['details'], 'price' => $entry['price'], ...$new];
    }

    /** Once a month a branch takes a piece off its shelf, and the workshop repairs the ones of the first month. */
    private function planDamage(): void
    {
        $damages = [
            ['handling_damage', 'سقطت أثناء ترتيب الرف.'],
            ['in_store_damage', 'خدش من زجاج الواجهة.'],
            ['other', 'بهت لون الخشب بقرب النافذة.'],
        ];
        foreach (array_slice($this->floor->calendar->months(), 0, ShopCalendar::FULL_MONTHS) as $index => $month) {
            foreach ($this->floor->branches() as $number => $branch) {
                $day = $this->floor->workingDay($branch, $month->addDays(7 + 6 * $number));
                [$reason, $note] = $damages[($index + $number) % count($damages)];
                $this->floor->timeline->at($this->floor->calendar->during($day, 0.8, $this->floor->hoursOf($branch)), fn () => $this->damage($branch, $reason, $note, $index === 0));
            }
        }
    }

    private function damage(string $branch, string $reason, string $note, bool $isRepaired): void
    {
        $shelf = array_filter($this->floor->stock($branch), fn (int $pieces, string $product): bool => $pieces >= self::LEAST_ON_SHELF && $this->floor->plan->products[$product]['ends'] === null, ARRAY_FILTER_USE_BOTH);
        if ($shelf === []) {
            return;
        }
        $product = (new Dice("damage {$branch} ".now()->toDateString()))->pick(array_keys($shelf));
        $goods = app(DamagedInventoryService::class);
        $unit = $goods->classifyInStoreDamage($this->floor->place($branch), $this->floor->keeperOf($branch), $this->floor->productId($product), 1, $reason, $note)['items'][0]['id'];
        if ($isRepaired) {
            $back = $this->floor->nextTime($branch, now()->toImmutable()->addDays(12), 0.3);
            $this->floor->timeline->at($back, fn () => $goods->receiveRepair($this->floor->place($branch), $this->floor->keeperOf($branch), $unit, 'رجعت من الورشة كالجديدة.'));
        }
    }

    /** One invoice waits for the workshop, and one for the rest of its money. */
    private function planInvoices(): void
    {
        $papers = app(ExpensesVendorsService::class);
        $this->invoice('salihiyah', 8, 'ورشة بردى للقيشاني', 360, '6 فازات، منها واحدة مكسورة.', fn (int $invoice) => $this->floor->atPlace('salihiyah', 6, 0.4, fn () => $papers->updateInvoiceStatus($this->floor->place('salihiyah'), $invoice, $this->floor->keeperOf('salihiyah'), [
            'status' => 'on_hold', 'hold_reason' => 'ننتظر من الورشة بديلاً عن الفازة المكسورة.',
        ])));
        $this->invoice('bab-sharqi', 5, 'معمل قاسيون لعلب الهدايا', 180, '40 علبة هدايا مبطّنة.', fn (int $invoice) => $this->floor->atPlace('bab-sharqi', 3, 0.6, fn () => $papers->createVendorPayment($this->floor->place('bab-sharqi'), $invoice, $this->floor->keeperOf('bab-sharqi'), [
            'request_key' => (new Dice('first part of the open invoice'))->uuid(), 'amount' => '80',
        ])));
    }

    /** @param Closure(int): void $next plans what follows for the invoice it gets */
    private function invoice(string $branch, int $daysAgo, string $workshop, int $total, string $received, Closure $next): void
    {
        $this->floor->atPlace($branch, $daysAgo, 0.2, fn () => $next(app(ExpensesVendorsService::class)->createVendorInvoice($this->floor->place($branch), $this->floor->keeperOf($branch), [
            'request_key' => (new Dice("invoice of {$workshop}"))->uuid(), 'vendor_name' => $workshop, 'total_amount' => (string) $total, 'received_note' => $received,
        ])['invoice']['id']));
    }

    /** The branch opened a return for its latest sale and has not finished it. */
    private function startReturnOfSale(string $branch): void
    {
        $sale = InStoreSale::query()->where('store_id', $this->floor->place($branch)->id)
            ->whereNotIn('id', InStoreSaleReturn::query()->select('in_store_sale_id'))->latest('confirmed_at')->latest('id')->value('id');
        if ($sale !== null) {
            $this->returns->takeBackSale($branch, $sale, 'sellable', confirm: false);
        }
    }
}
