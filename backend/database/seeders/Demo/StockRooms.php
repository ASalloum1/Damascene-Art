<?php

namespace Database\Seeders\Demo;

use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\StockTransfer;
use App\Services\backoffice\ProductRequestService;
use App\Services\backoffice\RestockReviewService;
use App\Services\customers\OrderStockAllocator;
use App\Services\inventory\StockTransferService;
use App\Services\online\OnlineInventoryService;
use App\Services\shared\NotificationService;
use App\Support\RestockProgress;
use Carbon\CarbonImmutable;
use Closure;

/**
 * How the products reach the places that sell them: the workshops deliver to the warehouse every
 * month, a place that runs low asks for more, and the online store has its own shelf, a part of the
 * warehouse and the branches behind it.
 */
final class StockRooms
{
    /** A place asks for more when the app calls a product low. */
    private const LOW = NotificationService::LOW_STOCK;

    /** The least a branch wants on its shelf of any product after new goods arrive. */
    private const FULL_SHELF = 9;

    /** A product that ends is on its way out from the start, so a branch never has many of it. */
    private const ENDING_SHELF = 4;

    /** The online store keeps its best sellers itself and leaves the others to the warehouse and the branches. */
    private const ONLINE_SHELF = 7;

    /** Pieces of each box of the film on the online shelf at the end. */
    private const FILM_PIECES = 4;

    /** A product that ends sold out or nearly so gets no new goods in its last days. */
    private const LAST_SUPPLY_DAYS = 40;

    /** What a workshop takes for a piece, as a part of its price in the shop. */
    public const COST = 0.42;

    /** Goods the warehouse received and the management has not paid for yet, in cents. */
    public private(set) int $owedToWorkshops = 0;

    /** @var array<int, array{string, string}> the place and the product of each restock line that still waits for goods */
    private array $waiting = [];

    /** @var array<string, list<string>> */
    private readonly array $words;

    public function __construct(private readonly ShopFloor $floor)
    {
        $this->words = require database_path('demo/supply.php');
    }

    public function fillShelves(): void
    {
        foreach (array_keys($this->floor->productIds) as $product) {
            foreach ($this->floor->plan->branchesWith($product) as $branch) {
                $this->add($branch, $product, $this->fullShelf($branch, $product));
            }
        }
        $online = app(OnlineInventoryService::class);
        $sources = [...$this->floor->branches(), ShopFloor::WAREHOUSE];
        foreach ($sources as $source) {
            $online->setSourceEnabled($this->floor->place($source)->id, true);
        }
        foreach (array_keys($this->floor->productIds) as $product) {
            $this->sellOnline($product);
        }
        $online->setSourceOrder(array_map(fn (string $source): int => $this->floor->place($source)->id, $sources));
        $this->fillOnlineShelf(0);
        $this->offerWarehouseOnline();
    }

    /** New goods: the warehouse gets them, sends each branch its shelf, and lends the online store a few. */
    public function introduce(string $product): void
    {
        $day = $this->floor->calendar->dayPlayed();
        $branches = $this->floor->plan->branchesWith($product);
        $shelves = array_combine($branches, array_map(fn (string $branch): int => $this->fullShelf($branch, $product), $branches));
        $quantity = $this->floor->demand->warehouseStock($product, $this->floor->calendar->monthOf($day)) + array_sum($shelves);
        if ($this->floor->has($product)) {
            $this->add(ShopFloor::WAREHOUSE, $product, $quantity);
        } else {
            $this->floor->addProduct($product, $quantity);
        }
        $this->owe($product, $quantity);
        $this->sellOnline($product);
        foreach ($shelves as $branch => $pieces) {
            $missing = $pieces - $this->floor->stock($branch)[$product];
            if ($missing > 0) {
                $this->move(ShopFloor::WAREHOUSE, $branch, $day, $this->transfer(ShopFloor::WAREHOUSE, $branch, $product, $missing));
            }
        }
        $this->offerWarehouseOnline();
    }

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        foreach (array_slice($calendar->months(), 1, preserve_keys: true) as $index => $month) {
            $delivery = $this->floor->workingDay(ShopFloor::WAREHOUSE, $month->addDays(1));
            $this->floor->at(ShopFloor::WAREHOUSE, $delivery, 0.1, fn () => $this->receiveFromWorkshops($index));
            $this->floor->at(ShopFloor::WAREHOUSE, $this->floor->workingDay(ShopFloor::WAREHOUSE, $delivery->addDay()), 0.4, $this->sendWhatWaited(...));
        }
        $this->floor->at(ShopFloor::WAREHOUSE, $this->lastSupplyDay(), 0.5, $this->sendLastPieces(...));
        $this->floor->inOffice(1, 0.95, $this->fillFilmBoxes(...));
        foreach ($calendar->days() as $day) {
            // Each place looks over its shelves on its own day of the week.
            foreach ([...$this->floor->branches(), ShopFloor::ONLINE] as $number => $place) {
                if ($day->dayOfWeek === 1 + $number) {
                    $this->floor->at($place, $day, 0.15, fn () => $this->askForMore($place, $day));
                }
            }
        }
    }

    /**
     * @param  list<string>  $products
     * @return array<string, int> pieces of each of them that a customer can order online now
     */
    public function onlinePieces(array $products): array
    {
        $ids = array_intersect_key($this->floor->productIds, array_flip($products));
        $available = app(OnlineInventoryService::class)->customerAvailability(Product::query()->whereKey($ids)->get());

        return array_map(fn (int $id): int => $available[$id], $ids);
    }

    /** The place that can send this part of an order instead of the one that lacks it. */
    public function anotherSource(OrderItemAllocation $part): ?int
    {
        return app(OrderStockAllocator::class)->suggestedAlternativeSources($part->fresh())[0]['store_id'] ?? null;
    }

    /** Whether the last pieces of the product are being sold, so nothing new comes in. */
    public function isEnding(string $product, CarbonImmutable $day): bool
    {
        return $this->floor->plan->runsOut($product) && $day->greaterThan($this->lastSupplyDay());
    }

    /** What a branch has on its shelf of a product after new goods arrive. */
    public function fullShelf(string $branch, string $product): int
    {
        if ($this->floor->plan->runsOut($product)) {
            return self::ENDING_SHELF;
        }

        return max(self::FULL_SHELF, (int) ceil(max(array_map(
            fn (int $month): float => $this->floor->demand->pieces($product, $branch, $month),
            range(0, ShopCalendar::FULL_MONTHS),
        )) * 1.5));
    }

    public function workshopsPaid(): void
    {
        $this->owedToWorkshops = 0;
    }

    /** The goods leave one place in the evening and reach the other, without the missing ones, on its next working morning. */
    public function move(string $from, string $to, CarbonImmutable $day, int $transfer, ?Closure $next = null, int $missing = 0): void
    {
        $calendar = $this->floor->calendar;
        $leaves = $this->floor->workingDay($from, $day);
        $arrives = $this->floor->workingDay($to, $leaves->addDay());
        $this->floor->at($from, $leaves, 0.9, fn () => app(StockTransferService::class)->ship($this->floor->keeperOf($from), $transfer, "demo-ship-{$transfer}"));
        $this->floor->at($to, $arrives, 0.1, function () use ($to, $transfer, $next, $missing): void {
            $quantity = StockTransfer::query()->findOrFail($transfer)->receivableQuantity() - $missing;
            app(StockTransferService::class)->receive($this->floor->keeperOf($to), $transfer, $quantity, "demo-receive-{$transfer}");
            if ($next !== null) {
                $next();
            }
        });
    }

    /** @return array<string, int> what a place holds without the goods already promised to another one */
    public function freeToSend(string $place): array
    {
        $promised = StockTransfer::query()->where('from_store_id', $this->floor->place($place)->id)->where('status', 'awaiting_sender')
            ->selectRaw('product_id, SUM(quantity) AS pieces')->groupBy('product_id')->pluck('pieces', 'product_id');
        $free = [];
        foreach ($this->floor->stock($place) as $product => $quantity) {
            $free[$product] = max(0, $quantity - (int) $promised->get($this->floor->productId($product)));
        }

        return $free;
    }

    /**
     * Behind the online shelf stand the warehouse and, for each product, one or two of the branches that
     * have it, so every branch has orders to prepare. Which ones depends on the product's own name, so a
     * new product changes nothing for the others.
     *
     * @return list<string>
     */
    private function onlineSourcesOf(string $product): array
    {
        $branches = $this->floor->plan->branchesWith($product);
        if ($branches === []) {
            return [ShopFloor::WAREHOUSE];
        }
        $dice = new Dice("online sources of {$product}");
        $first = $dice->between(0, count($branches) - 1);
        $sources = [$branches[$first], ShopFloor::WAREHOUSE];
        if ($dice->happens(50)) {
            $sources[] = $branches[($first + 1) % count($branches)];
        }

        return array_values(array_unique($sources));
    }

    private function sellOnline(string $product): void
    {
        foreach ($this->onlineSourcesOf($product) as $source) {
            app(OnlineInventoryService::class)->setProductSourceVisible($this->floor->productId($product), $this->floor->place($source)->id, true);
        }
    }

    private function receiveFromWorkshops(int $month): void
    {
        $stock = $this->floor->stock(ShopFloor::WAREHOUSE);
        foreach (array_keys($this->floor->productIds) as $product) {
            $wanted = $this->floor->demand->warehouseStock($product, $month);
            if (! $this->isEnding($product, now()->toImmutable()) && $stock[$product] < $wanted) {
                $this->add(ShopFloor::WAREHOUSE, $product, $wanted - $stock[$product]);
                $this->owe($product, $wanted - $stock[$product]);
            }
        }
        $this->fillOnlineShelf($month);
        $this->offerWarehouseOnline();
    }

    private function fillOnlineShelf(int $month): void
    {
        $online = $this->floor->stock(ShopFloor::ONLINE);
        foreach ($this->onOnlineShelf() as $product) {
            $pieces = $this->onlineShelf($product, $month) - $online[$product];
            $this->add(ShopFloor::ONLINE, $product, $pieces);
            $this->owe($product, max(0, $pieces));
        }
    }

    /** Whatever was sold this week, the film can be made today. */
    private function fillFilmBoxes(): void
    {
        $online = $this->floor->stock(ShopFloor::ONLINE);
        foreach ($this->floor->plan->filmBoxes as $product) {
            $pieces = max(0, self::FILM_PIECES - $online[$product]);
            $this->add(ShopFloor::ONLINE, $product, $pieces);
            $this->owe($product, $pieces);
        }
    }

    private function askForMore(string $place, CarbonImmutable $day): void
    {
        $dice = new Dice("restock {$place} {$day->toDateString()}");
        $onTheWay = StockTransfer::query()->where('to_store_id', $this->floor->place($place)->id)->whereIn('status', ['awaiting_sender', 'in_transit'])
            ->selectRaw('product_id, SUM(quantity) AS pieces')->groupBy('product_id')->pluck('pieces', 'product_id');
        $arrivals = $this->floor->plan->arrivals();
        $items = [];
        foreach ($this->floor->stock($place) as $product => $onShelf) {
            if (isset($arrivals[$product]) && $day < $this->floor->calendar->daysAgo($arrivals[$product])) {
                // Another branch has it already, and the first goods for everybody come in some days.
                continue;
            }
            $quantity = $onShelf + (int) $onTheWay->get($this->floor->productId($product));
            $full = $this->wantedShelf($place, $product);
            if ($full > 0 && $quantity <= min(self::LOW, ceil($full / 2)) && ! $this->isEnding($product, $day) && ! in_array([$place, $product], $this->waiting, true)) {
                // Now and then the manager leaves the quantity to the admin.
                $items[] = ['product_id' => $this->floor->productId($product), 'quantity' => $dice->happens(6) ? null : $full - $quantity];
            }
        }
        if ($items === []) {
            return;
        }
        $request = app(ProductRequestService::class)->submitRestock($this->floor->keeperOf($place), $this->floor->place($place), $items);
        $this->floor->at(ShopFloor::WAREHOUSE, $day, 0.6, fn () => $this->answer($place, $day, $request, $dice));
    }

    /**
     * The admin sends what the warehouse has. What it lacks comes from a branch with plenty, or waits for the
     * next goods of the workshops, and a few lines are refused.
     *
     * @param  array<string, mixed>  $request
     */
    private function answer(string $place, CarbonImmutable $day, array $request, Dice $dice): void
    {
        $review = app(RestockReviewService::class);
        $stock = $this->freeToSend(ShopFloor::WAREHOUSE);
        foreach ($request['lines'] as $line) {
            $product = array_search($line['product']['id'], $this->floor->productIds, true);
            if ($line['quantity'] !== null && $dice->happens(4)) {
                $review->transition($this->floor->admin(), $line['id'], 'closed', "demo-refuse-{$line['id']}", $dice->pick($this->words['refusals']));

                continue;
            }
            $wanted = $line['quantity'] ?? $this->wantedShelf($place, $product) - $this->floor->stock($place)[$product];
            $quantity = min($wanted, $stock[$product]);
            if ($quantity >= 4 && $line['quantity'] !== null && $dice->happens(8)) {
                $quantity = intdiv($quantity, 2);
            }
            if ($quantity > 0) {
                $this->allocate($place, $day, $line['id'], ShopFloor::WAREHOUSE, $quantity, isEstimate: $line['quantity'] === null);
            } elseif ($branch = $this->branchWithPlenty($product, $place, $wanted)) {
                $quantity = $wanted;
                $this->allocate($place, $day, $line['id'], $branch, $quantity, isEstimate: $line['quantity'] === null);
            } else {
                $review->transition($this->floor->admin(), $line['id'], 'awaiting_purchase', "demo-purchase-{$line['id']}");
            }
            if ($quantity < $wanted && $line['quantity'] !== null) {
                $this->waiting[$line['id']] = [$place, $product];
            }
        }
    }

    /** The workshops have delivered: the lines that waited get the rest, unless the place has enough by now. */
    private function sendWhatWaited(): void
    {
        $review = app(RestockReviewService::class);
        $stock = $this->freeToSend(ShopFloor::WAREHOUSE);
        foreach ($this->waiting as $lineId => [$place, $product]) {
            $line = ProductRequest::query()->with('restockAllocations.transfer')->findOrFail($lineId);
            $progress = RestockProgress::fromAllocations($line->restockAllocations);
            $rest = $line->quantity - $progress['received'] - $progress['outstanding'];
            $ended = $this->isEnding($product, now()->toImmutable());
            if ($rest <= 0 || $ended || $this->floor->stock($place)[$product] > self::LOW) {
                if ($rest > 0) {
                    $review->transition($this->floor->admin(), $lineId, 'closed', "demo-close-{$lineId}", $this->words[$ended ? 'ended' : 'enough']);
                }
                unset($this->waiting[$lineId]);

                continue;
            }
            $quantity = min($rest, $stock[$product]);
            if ($quantity <= 0) {
                continue;
            }
            if ($line->status === 'awaiting_purchase') {
                $review->transition($this->floor->admin(), $lineId, 'reopened', "demo-reopen-{$lineId}");
            }
            $this->allocate($place, $this->floor->calendar->dayPlayed(), $lineId, ShopFloor::WAREHOUSE, $quantity);
            $stock[$product] -= $quantity;
            if ($quantity === $rest) {
                unset($this->waiting[$lineId]);
            }
        }
    }

    private function allocate(string $place, CarbonImmutable $day, int $line, string $from, int $quantity, bool $isEstimate = false): void
    {
        $key = "demo-allocate-{$line}-".now()->getTimestamp();
        $allocation = app(RestockReviewService::class)->allocate($this->floor->admin(), $line, [
            'source_store_id' => $this->floor->place($from)->id, 'quantity' => $quantity, 'idempotency_key' => $key,
        ]);
        // The admin says when a request without a quantity has what it needs.
        $this->move($from, $place, $day, $allocation['transfer']['id'], ! $isEstimate ? null : function () use ($line): void {
            app(RestockReviewService::class)->transition($this->floor->admin(), $line, 'completed', "demo-complete-{$line}");
        });
    }

    /** What the warehouse still holds of a product that ends goes to the branches, which sell it to the last piece. */
    private function sendLastPieces(): void
    {
        $stock = $this->freeToSend(ShopFloor::WAREHOUSE);
        foreach (array_keys($this->floor->productIds) as $product) {
            if (! $this->isEnding($product, now()->toImmutable()->addSecond())) {
                continue;
            }
            app(OnlineInventoryService::class)->setWarehouseAllowance($this->floor->productId($product), 0);
            $branches = $this->floor->plan->branchesWith($product);
            foreach ($branches as $number => $branch) {
                $quantity = intdiv($stock[$product] + $number, count($branches));
                if ($quantity > 0) {
                    $this->move(ShopFloor::WAREHOUSE, $branch, $this->floor->calendar->dayPlayed(), $this->transfer(ShopFloor::WAREHOUSE, $branch, $product, $quantity));
                }
            }
        }
    }

    /** The other branch that can give this many pieces away and still has a good shelf. */
    private function branchWithPlenty(string $product, string $place, int $pieces): ?string
    {
        return array_find(
            array_diff($this->floor->plan->branchesWith($product), [$place]),
            fn (string $branch): bool => $this->freeToSend($branch)[$product] - $pieces > self::LOW,
        );
    }

    private function transfer(string $from, string $to, string $product, int $quantity): int
    {
        return app(StockTransferService::class)->createForAdmin($this->floor->admin(), [
            'from_store_id' => $this->floor->place($from)->id, 'to_store_id' => $this->floor->place($to)->id,
            'product_id' => $this->floor->productId($product), 'quantity' => $quantity,
        ])['id'];
    }

    private function add(string $place, string $product, int $quantity): void
    {
        if ($quantity > 0) {
            app(ProductRequestService::class)->directAdd(
                $place === ShopFloor::ONLINE ? $this->floor->onlineManager() : $this->floor->admin(),
                $this->floor->place($place),
                ['product_id' => $this->floor->productId($product), 'quantity' => $quantity],
            );
        }
    }

    private function owe(string $product, int $quantity): void
    {
        $this->owedToWorkshops += (int) round($this->floor->plan->products[$product]['price'] * self::COST) * $quantity * 100;
    }

    private function wantedShelf(string $place, string $product): int
    {
        if ($place === ShopFloor::ONLINE) {
            return in_array($product, $this->onOnlineShelf(), true) ? $this->onlineShelf($product, $this->floor->calendar->monthOf($this->floor->calendar->dayPlayed())) : 0;
        }

        return $this->floor->plan->isSoldAt($product, $place) ? $this->fullShelf($place, $product) : 0;
    }

    private function onlineShelf(string $product, int $month): int
    {
        return (int) ceil($this->floor->demand->pieces($product, ShopFloor::ONLINE, $month)) + 2;
    }

    /** @return list<string> what the online store keeps itself: its best sellers and the boxes of the film */
    private function onOnlineShelf(): array
    {
        $weights = array_map(
            fn (array $product): int => $product['ends'] === null ? $product['sells'][ShopFloor::ONLINE] : 0,
            array_intersect_key($this->floor->plan->products, $this->floor->productIds),
        );
        arsort($weights);

        return array_values(array_unique([...array_slice(array_keys($weights), 0, self::ONLINE_SHELF), ...array_filter($this->floor->plan->filmBoxes, $this->floor->has(...))]));
    }

    /** The warehouse lends the online store a few pieces of what it does not keep on its own shelf. */
    private function offerWarehouseOnline(): void
    {
        $stock = $this->floor->stock(ShopFloor::WAREHOUSE);
        foreach (array_diff(array_keys($stock), $this->onOnlineShelf()) as $product) {
            if (! $this->isEnding($product, now()->toImmutable())) {
                app(OnlineInventoryService::class)->setWarehouseAllowance($this->floor->productId($product), min(3, $stock[$product]));
            }
        }
    }

    private function lastSupplyDay(): CarbonImmutable
    {
        return $this->floor->workingDayBefore(ShopFloor::WAREHOUSE, $this->floor->calendar->daysAgo(self::LAST_SUPPLY_DAYS));
    }
}
