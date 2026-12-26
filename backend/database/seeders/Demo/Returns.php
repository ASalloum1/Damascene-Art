<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\CustomerReturnRequest;
use App\Models\CustomerReturnVisitItem;
use App\Services\returns\CustomerReturnRequestService;
use App\Services\returns\CustomerReturnService;
use App\Services\returns\InStoreSaleReturnService;
use App\Services\treasury\BranchSettlementService;
use App\Support\ReturnWindow;
use Carbon\CarbonImmutable;

/** What customers bring back, to the branch that sold it or from an online order, and how the online store pays the branch. */
final readonly class Returns
{
    /** The online store keeps this much, in cents, whatever it sends to a branch. */
    private const ONLINE_CHANGE = 150_00;

    /** An envelope with less than this, in cents, is counted right. */
    private const LEAST_SHORT_ENVELOPE = 60_00;

    public function __construct(private ShopFloor $floor, private Management $management) {}

    /** Every Monday the online store sends each branch what it paid back for online orders. */
    public function plan(): void
    {
        foreach ($this->floor->calendar->days() as $day) {
            if ($day->dayOfWeek === CarbonImmutable::MONDAY) {
                $this->floor->timeline->at($this->floor->calendar->during($day, 0.5), fn () => $this->settle());
            }
        }
    }

    /** One piece of a delivered order comes back to a branch while its return window is open. Some customers come without asking first. */
    public function bringBack(Cart $order, Dice $dice): void
    {
        [$reason, $decision, $note] = $dice->pick([
            ['store_error', 'promised', 'نسي العميل القطعة في البيت، ويحضرها خلال أيام.'],
            ['customer_preference', 'accepted_sellable', 'لون الخشب أغمق من المتوقع.'],
            ['customer_preference', 'accepted_sellable', null],
            ['arrival_damage', 'accepted_damaged', 'خدش طويل على الغطاء.'],
            ['arrival_damage', 'accepted_damaged', 'انكسرت الزاوية في الطريق.'],
            ['store_error', 'accepted_sellable', 'وصل منتج غير المطلوب.'],
            ['customer_preference', 'rejected', 'عليها آثار استعمال.'],
        ]);
        $delivered = $this->floor->calendar->now->setTimestamp(now()->getTimestamp());
        if ($dice->happens(80)) {
            $this->floor->timeline->at($delivered->addHours($dice->between(2, 9)), fn () => $this->request($order, [[$reason, $decision === 'promised' ? null : $note]]));
        }
        // The branch that sells the product can put it back on its shelf.
        $theirs = $this->floor->branchesSelling($order);
        foreach ($dice->happens(50) ? [1, 2, 3] : [2, 3] as $days) {
            $day = $delivered->startOfDay()->addDays($days);
            $branches = array_filter($theirs, fn (string $branch): bool => $this->floor->isOpen($branch, $day));
            if ($days <= ReturnWindow::DAYS && $branches !== []) {
                $branch = $dice->pick($branches);
                $this->floor->timeline->at($this->floor->calendar->during($day, 0.1 + $dice->share() * 0.8, $this->floor->hoursOf($branch)), function () use ($order, $branch, $decision, $reason, $note, $dice): void {
                    $this->visit($order, $branch, [[$decision, $decision === 'rejected' ? 'customer_damage' : $reason, $note]]);
                    if ($decision === 'promised') {
                        $this->floor->timeline->at($this->floor->nextTime($branch, CarbonImmutable::now()->addDays($dice->between(2, 6)), 0.5), fn () => $this->keepOrForget($order, $branch, $dice->happens(60)));
                    }
                });

                return;
            }
        }
    }

    /**
     * The customer asks on the website to bring back pieces of the order's first product.
     *
     * @param  non-empty-list<array{string, ?string}>  $pieces  the reason and the note of each piece
     */
    public function request(Cart $order, array $pieces): void
    {
        $line = $order->productCarts()->orderBy('id')->firstOrFail();
        app(CustomerReturnRequestService::class)->submit(Customer::query()->findOrFail($order->customer_id), $order->id, ['items' => array_map(
            fn (int $index): array => ['product_cart_id' => $line->id, 'unit_ordinal' => $index + 1, 'reason' => $pieces[$index][0], 'note' => $pieces[$index][1]],
            array_keys($pieces),
        )]);
    }

    /** The customer brings the piece they promised, or the branch hears that they keep it. */
    private function keepOrForget(Cart $order, string $branch, bool $comes): void
    {
        if ($comes) {
            $this->visit($order, $branch, [['accepted_sellable', 'store_error', 'أحضر العميل القطعة التي وعد بها.']]);

            return;
        }
        $promise = $this->openPromise($order->productCarts()->orderBy('id')->firstOrFail()->id, 1);
        app(CustomerReturnRequestService::class)->closePromise($this->floor->keeperOf($branch), $promise, 'اتصلنا بالعميل، وقرّر الاحتفاظ بالقطعة.');
    }

    /** The visit item where the customer promised to bring this piece later. */
    private function openPromise(int $line, int $ordinal): ?int
    {
        return CustomerReturnVisitItem::query()->where('product_cart_id', $line)->where('unit_ordinal', $ordinal)->where('decision', 'promised')->whereNull('promise_resolution')->value('id');
    }

    /**
     * The branch looks at the pieces of the request, or at those of the order's first product when the customer
     * did not ask before, and pays, or leaves its draft open.
     *
     * @param  non-empty-list<array{string, string, ?string}>  $pieces  the decision, the reason and the note of each piece
     */
    public function visit(Cart $order, string $branch, array $pieces, bool $confirm = true): void
    {
        $request = CustomerReturnRequest::query()->with('items')->where('cart_id', $order->id)->where('status', 'open')->first();
        $firstLine = $order->productCarts()->orderBy('id')->firstOrFail()->id;
        $visits = app(CustomerReturnService::class);
        $draft = $visits->createDraft($this->floor->place($branch), $this->floor->keeperOf($branch), [
            'order_number' => $order->order_number, 'return_request_id' => $request?->id,
            'items' => array_map(function (int $index) use ($request, $firstLine, $pieces): array {
                $asked = $request?->items[$index];
                $line = $asked->product_cart_id ?? $firstLine;
                $ordinal = $asked->unit_ordinal ?? $index + 1;

                return [
                    'product_cart_id' => $line, 'unit_ordinal' => $ordinal, 'return_request_item_id' => $asked?->id, 'fulfills_visit_item_id' => $this->openPromise($line, $ordinal),
                    'decision' => $pieces[$index][0], 'reason' => $pieces[$index][1], 'note' => $pieces[$index][2],
                ];
            }, array_keys($pieces)),
        ]);
        if ($confirm) {
            // A quiet branch may have less cash than the piece cost.
            $this->management->cover($branch, (int) round($draft['due_amount'] * 100), 'لردّ مبلغ مرتجع.');
            $visits->confirmVisit($this->floor->place($branch), $this->floor->keeperOf($branch), $draft['id'], []);
        }
    }

    /** The first piece of an in-store sale comes back, and the branch gives its price back. */
    public function takeBackSale(string $branch, int $sale, string $outcome, bool $confirm = true): void
    {
        $returns = app(InStoreSaleReturnService::class);
        $line = $returns->lookup($this->floor->place($branch), $sale)['items'][0];
        $return = $returns->save($this->floor->place($branch), $this->floor->keeperOf($branch), ['sale_id' => $sale, 'items' => [[
            'sale_item_id' => $line['id'], 'unit_ordinal' => 1, 'outcome' => $outcome,
            'rejected_condition' => $outcome === 'rejected' ? 'damaged' : null,
        ]]], null);
        if ($confirm) {
            $this->management->cover($branch, (int) round((float) $line['units'][0]['share'] * 100), 'لردّ مبلغ مرتجع.');
            $returns->confirm($this->floor->place($branch), $this->floor->keeperOf($branch), $return['id'], $return['revision']);
        }
    }

    /**
     * @param  string|null  $only  the branch that gets its money now, all of them when left out
     * @param  bool  $staysShort  a note is missing in the envelope, and nobody has decided about it yet
     */
    public function settle(?string $only = null, bool $staysShort = false): void
    {
        $due = [];
        foreach (app(BranchSettlementService::class)->onlineIndex($this->floor->onlineManager())['branches'] as $branch) {
            $due[$branch['id']] = (int) round($branch['available_amount'] * 100);
        }
        foreach (array_filter($due) as $storeId => $cents) {
            if ($only === null || $only === $this->floor->placeOf($storeId)) {
                $this->send($this->floor->placeOf($storeId), $cents, $staysShort);
            }
        }
    }

    private function send(string $branch, int $cents, bool $staysShort): void
    {
        $key = "demo-settlement-{$branch}-".now()->getTimestamp();
        $this->management->cover(ShopFloor::ONLINE, $cents + self::ONLINE_CHANGE, 'لتسديد مرتجعات الطلبات إلى الفروع.');
        $settlements = app(BranchSettlementService::class);
        $settlement = $settlements->send($this->floor->onlineManager(), [
            'branch_store_id' => $this->floor->place($branch)->id, 'amount' => Money::text($cents), 'idempotency_key' => $key,
        ])['settlement']['id'];
        // Now and then a note is missing in the envelope. The admin lets the online store pay it again.
        $missing = $staysShort || ($cents > self::LEAST_SHORT_ENVELOPE && (new Dice($key))->happens(22)) ? 10_00 : 0;
        $this->floor->timeline->at($this->floor->nextTime($branch, CarbonImmutable::now()->addHours(12), 0.4), function () use ($settlements, $settlement, $branch, $cents, $missing, $staysShort, $key): void {
            $settlements->receive($this->floor->keeperOf($branch), $settlement, ['amount' => Money::text($cents - $missing), 'idempotency_key' => $key]);
            if ($missing > 0 && ! $staysShort) {
                $this->floor->timeline->at($this->floor->nextTime(ShopFloor::WAREHOUSE, CarbonImmutable::now()->addDay(), 0.4), fn () => $settlements->releaseShortfall($this->floor->admin(), $settlement, [
                    'amount' => Money::text($missing), 'reason' => 'نقصت ورقة 10 دولارات في المغلّف، ويدفعها المتجر الإلكتروني مع الدفعة القادمة.', 'idempotency_key' => "{$key}-release",
                ]));
            }
        });
    }
}
