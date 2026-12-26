<?php

namespace Database\Seeders\Demo;

use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\StockTransfer;
use App\Services\backoffice\ProductRequestService;
use App\Services\backoffice\RestockReviewService;
use App\Services\customers\OrderStockAllocator;
use App\Services\inventory\StockTransferService;
use App\Services\online\OnlineInventoryService;
use Carbon\CarbonImmutable;

/**
 * How the products reach the places that sell them: the workshops deliver to the warehouse every
 * month, a branch that runs low asks for more, and the online store has its own shelf, a part of the
 * warehouse and the branches behind it.
 */
final readonly class StockRooms
{
    /** The app calls a product low at this many pieces, and that is when a branch asks for more. */
    private const LOW = 5;

    /** The least a branch wants on its shelf of any product after new goods arrive. */
    private const FULL_SHELF = 9;

    /** The online store keeps its best sellers itself and leaves the others to the warehouse and the branches. */
    private const ONLINE_SHELF = 7;

    /** A product that ends sold out or nearly so gets no new goods in its last days. */
    private const LAST_SUPPLY_DAYS = 40;

    public function __construct(private ShopFloor $floor) {}

    public function fillShelves(): void
    {
        foreach (array_keys($this->floor->plan->products) as $product) {
            foreach ($this->floor->branches() as $branch) {
                $this->add($branch, $product, $this->fullShelf($branch, $product));
            }
        }
        $online = app(OnlineInventoryService::class);
        $sources = [...$this->floor->branches(), ShopFloor::WAREHOUSE];
        foreach ($sources as $source) {
            $online->setSourceEnabled($this->floor->place($source)->id, true);
            foreach (array_keys($this->floor->plan->products) as $product) {
                $online->setProductSourceVisible($this->floor->productId($product), $this->floor->place($source)->id, in_array($source, $this->onlineSourcesOf($product), true));
            }
        }
        $online->setSourceOrder(array_map(fn (string $source): int => $this->floor->place($source)->id, $sources));
        foreach ($this->onlineBestSellers() as $product) {
            $this->add(ShopFloor::ONLINE, $product, (int) ceil($this->floor->plan->monthlyDemand($product, ShopFloor::ONLINE, 0)));
        }
        $this->offerWarehouseOnline();
    }

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        foreach (array_slice($calendar->months(), 1) as $index => $month) {
            $this->floor->timeline->at($calendar->during($month->addDays(1), 0.1), fn () => $this->receiveFromWorkshops($index + 1));
        }
        $this->floor->timeline->at($calendar->during($calendar->daysAgo(self::LAST_SUPPLY_DAYS), 0.5), $this->sendLastPieces(...));
        foreach ($calendar->days() as $day) {
            foreach ($this->floor->branches() as $number => $branch) {
                // Each branch looks over its shelves on its own day of the week.
                if ($day->dayOfWeek === 1 + $number) {
                    $this->floor->timeline->at($calendar->during($day, 0.15, $this->floor->hoursOf($branch)), fn () => $this->askForMore($branch, $day));
                }
            }
        }
    }

    /** @return array<string, int> pieces of each product that a customer can order online now */
    public function onlinePieces(): array
    {
        $available = app(OnlineInventoryService::class)->customerAvailability(Product::query()->whereKey($this->floor->productIds)->get());

        return array_map(fn (int $id): int => $available[$id], $this->floor->productIds);
    }

    /** The place that can send this part of an order instead of the one that lacks it. */
    public function anotherSource(OrderItemAllocation $part): ?int
    {
        return app(OrderStockAllocator::class)->suggestedAlternativeSources($part->fresh())[0]['store_id'] ?? null;
    }

    /**
     * Behind the online shelf stand the warehouse and, for each product, one or two of the branches, so
     * every branch has orders to prepare.
     *
     * @return list<string>
     */
    private function onlineSourcesOf(string $product): array
    {
        $branches = $this->floor->branches();
        $number = array_search($product, array_keys($this->floor->plan->products), true);
        $sources = [$branches[$number % count($branches)], ShopFloor::WAREHOUSE];
        if ($number % 2 === 0) {
            $sources[] = $branches[($number + 1) % count($branches)];
        }

        return $sources;
    }

    /** Whether the last pieces of the product are being sold, so nothing new comes in. */
    public function isEnding(string $product, CarbonImmutable $day): bool
    {
        return $this->floor->plan->products[$product]['ends'] !== null
            && $day->greaterThan($this->floor->calendar->daysAgo(self::LAST_SUPPLY_DAYS));
    }

    private function receiveFromWorkshops(int $month): void
    {
        $day = now()->toImmutable();
        $stock = $this->floor->stock(ShopFloor::WAREHOUSE);
        foreach (array_keys($this->floor->plan->products) as $product) {
            $wanted = $this->floor->plan->warehouseStock($product, $month);
            if (! $this->isEnding($product, $day) && $stock[$product] < $wanted) {
                $this->add(ShopFloor::WAREHOUSE, $product, $wanted - $stock[$product]);
            }
        }
        $online = $this->floor->stock(ShopFloor::ONLINE);
        foreach ($this->onlineBestSellers() as $product) {
            $wanted = (int) ceil($this->floor->plan->monthlyDemand($product, ShopFloor::ONLINE, $month));
            if ($online[$product] < $wanted) {
                $this->add(ShopFloor::ONLINE, $product, $wanted - $online[$product]);
            }
        }
        $this->offerWarehouseOnline();
    }

    private function askForMore(string $branch, CarbonImmutable $day): void
    {
        $low = array_filter(
            $this->floor->stock($branch),
            fn (int $quantity, string $product): bool => $quantity <= self::LOW && ! $this->isEnding($product, $day),
            ARRAY_FILTER_USE_BOTH,
        );
        if ($low === []) {
            return;
        }
        $items = [];
        foreach ($low as $product => $quantity) {
            $items[] = ['product_id' => $this->floor->productId($product), 'quantity' => $this->fullShelf($branch, $product) - $quantity];
        }
        $request = app(ProductRequestService::class)->submitRestock($this->floor->keeperOf($branch), $this->floor->place($branch), $items);
        $this->floor->timeline->at($this->floor->calendar->during($day, 0.6), fn () => $this->sendTheGoods($branch, $day, $request));
    }

    /** @param array<string, mixed> $request the branch's restock request */
    private function sendTheGoods(string $branch, CarbonImmutable $day, array $request): void
    {
        $stock = $this->freeToSend();
        foreach ($request['lines'] as $line) {
            $quantity = min($line['quantity'], $stock[array_search($line['product']['id'], $this->floor->productIds, true)]);
            if ($quantity === 0) {
                app(RestockReviewService::class)->transition($this->floor->admin(), $line['id'], 'awaiting_purchase', "demo-purchase-{$line['id']}");

                continue;
            }
            $allocation = app(RestockReviewService::class)->allocate($this->floor->admin(), $line['id'], [
                'source_store_id' => $this->floor->place(ShopFloor::WAREHOUSE)->id, 'quantity' => $quantity, 'idempotency_key' => "demo-allocate-{$line['id']}",
            ]);
            $this->move($branch, $day, $allocation['transfer']['id']);
        }
    }

    /** What the warehouse still holds of a product that ends goes to the branches, which sell it to the last piece. */
    private function sendLastPieces(): void
    {
        $stock = $this->freeToSend();
        $branches = $this->floor->branches();
        foreach (array_keys($this->floor->plan->products) as $product) {
            if (! $this->isEnding($product, now()->toImmutable()->addSecond())) {
                continue;
            }
            app(OnlineInventoryService::class)->setWarehouseAllowance($this->floor->productId($product), 0);
            foreach ($branches as $number => $branch) {
                $quantity = intdiv($stock[$product] + $number, count($branches));
                if ($quantity > 0) {
                    $transfer = app(StockTransferService::class)->createForAdmin($this->floor->admin(), [
                        'from_store_id' => $this->floor->place(ShopFloor::WAREHOUSE)->id, 'to_store_id' => $this->floor->place($branch)->id,
                        'product_id' => $this->floor->productId($product), 'quantity' => $quantity,
                    ]);
                    $this->move($branch, $this->floor->calendar->daysAgo(self::LAST_SUPPLY_DAYS), $transfer['id']);
                }
            }
        }
    }

    /** @return array<string, int> what the warehouse holds without the goods already promised to a branch */
    private function freeToSend(): array
    {
        $promised = StockTransfer::query()->where('from_store_id', $this->floor->place(ShopFloor::WAREHOUSE)->id)->where('status', 'awaiting_sender')
            ->selectRaw('product_id, SUM(quantity) AS pieces')->groupBy('product_id')->pluck('pieces', 'product_id');
        $free = [];
        foreach ($this->floor->stock(ShopFloor::WAREHOUSE) as $product => $quantity) {
            $free[$product] = max(0, $quantity - (int) $promised->get($this->floor->productId($product)));
        }

        return $free;
    }

    /** The goods leave the warehouse in the evening and reach the branch on its next working morning. */
    private function move(string $branch, CarbonImmutable $day, int $transfer): void
    {
        $calendar = $this->floor->calendar;
        $arrival = $this->floor->workingDay($branch, $day->addDay());
        $this->floor->timeline->at($calendar->during($day, 0.9), fn () => app(StockTransferService::class)->ship($this->floor->admin(), $transfer, "demo-ship-{$transfer}"));
        $this->floor->timeline->at($calendar->during($arrival, 0.1, $this->floor->hoursOf($branch)), fn () => $this->receive($branch, $transfer));
    }

    private function receive(string $branch, int $transfer): void
    {
        $quantity = StockTransfer::query()->findOrFail($transfer)->receivableQuantity();
        app(StockTransferService::class)->receive($this->floor->keeperOf($branch), $transfer, $quantity, "demo-receive-{$transfer}");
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

    private function fullShelf(string $branch, string $product): int
    {
        return max(self::FULL_SHELF, (int) ceil(max(array_map(
            fn (int $month): float => $this->floor->plan->monthlyDemand($product, $branch, $month),
            range(0, ShopCalendar::FULL_MONTHS),
        )) * 1.5));
    }

    /** @return list<string> */
    private function onlineBestSellers(): array
    {
        $weights = array_map(fn (array $product): int => $product['ends'] === null ? $product['sells'][ShopFloor::ONLINE] : 0, $this->floor->plan->products);
        arsort($weights);

        return array_slice(array_keys($weights), 0, self::ONLINE_SHELF);
    }

    /** The warehouse lends the online store a few pieces of what it does not keep on its own shelf. */
    private function offerWarehouseOnline(): void
    {
        $stock = $this->floor->stock(ShopFloor::WAREHOUSE);
        foreach (array_diff(array_keys($stock), $this->onlineBestSellers()) as $product) {
            app(OnlineInventoryService::class)->setWarehouseAllowance($this->floor->productId($product), min(3, $stock[$product]));
        }
    }
}
