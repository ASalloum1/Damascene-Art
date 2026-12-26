<?php

namespace Database\Seeders\Demo;

use App\Models\Product;
use App\Services\backoffice\PointOfSaleService;
use Carbon\CarbonImmutable;

/** The sales in the branches, some of which come back. */
final readonly class BranchDays
{
    /** The last pieces of a product that ends are sold over this many days, one more on every second day. */
    private const LAST_PIECES_DAYS = 21;

    public function __construct(private ShopFloor $floor, private StockRooms $stockRooms, private Returns $returns, private Coupons $coupons) {}

    public function plan(): void
    {
        foreach ($this->floor->branches() as $branch) {
            $this->planSales($branch);
        }
    }

    /** Sales of the running month that come after today are planned too and never happen. */
    private function planSales(string $branch): void
    {
        $calendar = $this->floor->calendar;
        foreach ($calendar->months() as $index => $month) {
            $moments = $this->floor->demand->moments($branch, $index, $this->floor->hoursOf($branch), new Dice("sales {$branch} {$month->format('Y-m')}"));
            foreach ($moments as $sale => $moment) {
                $this->floor->timeline->at($moment, fn () => $this->sell($branch, new Dice("sale {$branch} {$month->format('Y-m')} {$sale}")));
            }
        }
        // A quiet branch may not have had enough customers for its last pieces, and one can come back in
        // the last days, so yesterday and today somebody comes for what is still over.
        foreach (array_keys(array_filter($this->floor->plan->products, $this->floor->plan->runsOut(...), ARRAY_FILTER_USE_KEY)) as $product) {
            foreach ([1, 0] as $daysAgo) {
                $dice = new Dice("last {$product} {$branch} {$daysAgo}");
                $this->floor->atPlace($branch, $daysAgo, 0.75 + $dice->share() * 0.2, function () use ($branch, $product, $dice): void {
                    $pieces = $this->lastPieces($branch)[$product] ?? 0;
                    if ($pieces > 0) {
                        $this->confirm($branch, $dice, [$product => $pieces]);
                    }
                });
            }
        }
    }

    private function sell(string $branch, Dice $dice): void
    {
        // The last pieces of a product go in the branch's usual sales, and nobody brings one back.
        if ($last = $this->lastPieces($branch)) {
            $product = $dice->pick(array_keys($last));
            $this->confirm($branch, $dice, [$product => min(2, $last[$product])]);

            return;
        }
        $stock = array_filter($this->floor->stock($branch), fn (string $product): bool => ! $this->stockRooms->isEnding($product, now()->toImmutable()), ARRAY_FILTER_USE_KEY);
        $quantities = $this->floor->plan->basket($branch, $stock, $dice);
        if ($quantities === []) {
            return;
        }
        $coupon = $this->coupons->forSale($dice);
        $terms = match (true) {
            $coupon !== null => ['coupon_code' => $coupon],
            // A regular customer talks the price down to the next round figure.
            $dice->happens(7) => ['final_total' => (string) (intdiv((int) ($this->priceOf($quantities) * 0.95), 5) * 5)],
            default => [],
        };
        $sale = $this->confirm($branch, $dice, $quantities, $terms);
        if ($dice->happens(5)) {
            $outcome = $dice->pick(['sellable', 'sellable', 'sellable', 'damaged', 'rejected']);
            $back = $this->floor->nextTime($branch, CarbonImmutable::now()->addDay(), $dice->share());
            $this->floor->timeline->at($back, fn () => $this->returns->takeBackSale($branch, $sale, $outcome));
        }
    }

    /** @return array<string, int> of each product that ends, the pieces the branch has over what it may still have on this day */
    private function lastPieces(string $branch): array
    {
        $calendar = $this->floor->calendar;
        $daysAgo = (int) round($calendar->dayPlayed()->diffInDays($calendar->today));
        if ($daysAgo > self::LAST_PIECES_DAYS) {
            return [];
        }
        $over = [];
        $place = array_search($branch, $this->floor->branches(), true);
        foreach (array_keys(array_filter($this->floor->plan->products, $this->floor->plan->runsOut(...), ARRAY_FILTER_USE_KEY)) as $number => $product) {
            // Each branch has its own last day for each product, so they do not all go at once: 1, 5 or 9 days ago.
            $lastDay = 1 + 4 * (($place + $number) % 3);
            $over[$product] = $this->floor->stock($branch)[$product] - $this->floor->plan->products[$product]['ends'] - intdiv(max(0, $daysAgo - $lastDay + 1), 2);
        }

        return array_filter($over, fn (int $pieces): bool => $pieces > 0);
    }

    /**
     * @param  array<string, int>  $quantities
     * @param  array<string, string>  $terms
     */
    private function confirm(string $branch, Dice $dice, array $quantities, array $terms = []): int
    {
        $items = [];
        foreach ($quantities as $product => $quantity) {
            $items[] = ['product_id' => $this->floor->productId($product), 'quantity' => $quantity];
        }

        return app(PointOfSaleService::class)->confirmSale($this->floor->place($branch), $this->floor->keeperOf($branch), [
            'confirmation_key' => $dice->uuid(), 'items' => $items, ...$terms,
        ])['id'];
    }

    /** @param array<string, int> $quantities */
    private function priceOf(array $quantities): float
    {
        $prices = Product::query()->whereKey(array_map($this->floor->productId(...), array_keys($quantities)))->pluck('new_price', 'id');

        return array_sum(array_map(fn (string $product, int $pieces): float => $prices[$this->floor->productId($product)] * $pieces, array_keys($quantities), $quantities));
    }
}
