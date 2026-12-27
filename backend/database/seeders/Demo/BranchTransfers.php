<?php

namespace Database\Seeders\Demo;

use App\Services\inventory\StockTransferService;
use App\Services\shared\NotificationService;
use Carbon\CarbonImmutable;
use Closure;

/** The pieces the places send each other through the year: some do not leave, some arrive short, and the missing one is found, lost or late. */
final readonly class BranchTransfers
{
    /** Who sends pieces keeps more of them than the app calls low. */
    private const STAYS = NotificationService::LOW_STOCK + 1;

    /** @var array<string, mixed> */
    private array $words;

    public function __construct(private ShopFloor $floor, private StockRooms $stockRooms)
    {
        $this->words = require database_path('demo/transfers.php');
    }

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        $dice = new Dice('days of the transfers between the places');
        for ($day = $calendar->firstDay->addDays(12); $day < $calendar->today; $day = $day->addDays($dice->between(4, 8))) {
            [$from, $to] = $dice->pick($this->words['routes']);
            $leaves = $this->floor->workingDay($from, $day);
            $this->floor->at($from, $leaves, 0.2 + 0.3 * $dice->share(), fn () => $this->send($from, $to, $leaves, new Dice("transfer {$leaves->toDateString()}")));
        }
        foreach ($this->words['open'] as $number => $transfer) {
            $this->planOpen($transfer, $number);
        }
    }

    private function send(string $from, string $to, CarbonImmutable $day, Dice $dice): void
    {
        $product = $this->productFor($from, $to, $dice);
        if ($product === null) {
            return;
        }
        $transfer = $this->ask($from, $to, $product, min($dice->between(2, 5), $this->stockRooms->freeToSend($from)[$product] - self::STAYS));
        $fate = $dice->between(1, 100);
        if ($fate <= 8) {
            $this->at($from, 0.75, fn () => app(StockTransferService::class)->cancel($this->floor->keeperOf($from), $transfer, "demo-cancel-{$transfer}"));
        } elseif ($fate <= 32) {
            $this->stockRooms->move($from, $to, $day, $transfer, fn () => $this->missPiece($from, $to, $transfer, $dice), missing: 1);
        } else {
            $this->stockRooms->move($from, $to, $day, $transfer);
        }
    }

    /** One piece did not arrive. The sender finds it, the admin gives it up, or it comes with the next car. */
    private function missPiece(string $from, string $to, int $transfer, Dice $dice): void
    {
        $transfers = app(StockTransferService::class);
        $fate = $dice->between(1, 100);
        if ($fate <= 50) {
            $this->at($from, 0.7, function () use ($transfers, $from, $transfer): void {
                $transfers->reportFound($this->floor->keeperOf($from), $transfer, 1, "demo-found-{$transfer}");
                $this->at(ShopFloor::WAREHOUSE, 0.35, fn () => $transfers->resolveFound($this->floor->admin(), $transfer, 1, "demo-release-{$transfer}"), days: 1);
            });
        } elseif ($fate <= 78) {
            $reason = $dice->pick($this->words['lost']);
            $this->at(ShopFloor::WAREHOUSE, 0.5, fn () => $transfers->resolveLost($this->floor->admin(), $transfer, 1, $reason, "demo-lost-{$transfer}"), days: 3);
        } else {
            $this->at($to, 0.4, fn () => $transfers->receive($this->floor->keeperOf($to), $transfer, 1, "demo-late-{$transfer}"), days: 2);
        }
    }

    /** @param array<string, mixed> $open */
    private function planOpen(array $open, int $number): void
    {
        // Who has not sent the goods yet is a branch that works today.
        $from = isset($open['left']) ? $open['from'] : $this->floor->openOn(0, $open['from']);
        $to = $from === $open['to'] ? $open['from'] : $open['to'];
        $this->floor->atPlace($from, $open['left'] ?? 0, 0.4, function () use ($open, $number, $from, $to): void {
            $free = $this->stockRooms->freeToSend($from);
            $product = $free[$open['product']] >= $open['pieces'] ? $open['product'] : $this->productFor($from, $to, new Dice("open transfer {$number}"));
            if ($product === null) {
                return;
            }
            $transfer = $this->ask($from, $to, $product, $open['pieces']);
            if (! isset($open['left'])) {
                return;
            }
            $transfers = app(StockTransferService::class);
            $transfers->ship($this->floor->keeperOf($from), $transfer, "demo-ship-{$transfer}");
            if (isset($open['arrived'])) {
                $this->floor->atPlace($to, $open['arrived'], 0.2, fn () => $transfers->receive($this->floor->keeperOf($to), $transfer, $open['pieces'] - 1, "demo-receive-{$transfer}"));
            }
            if (isset($open['found'])) {
                $this->floor->atPlace($from, $open['found'], 0.8, fn () => $transfers->reportFound($this->floor->keeperOf($from), $transfer, 1, "demo-found-{$transfer}"));
            }
        });
    }

    /** A product the sender has plenty of and the other place sells, or null when there is none. */
    private function productFor(string $from, string $to, Dice $dice): ?string
    {
        $isBranch = in_array($to, $this->floor->branches(), true);
        $there = $this->floor->stock($to);
        $plenty = array_filter($this->stockRooms->freeToSend($from), fn (int $pieces, string $product): bool => $pieces > self::STAYS && $there[$product] <= $pieces
            && (! $isBranch || $this->floor->plan->isSoldAt($product, $to)) && ! $this->floor->plan->runsOut($product), ARRAY_FILTER_USE_BOTH);

        return $plenty === [] ? null : $dice->pick(array_keys($plenty));
    }

    private function ask(string $from, string $to, string $product, int $pieces): int
    {
        $transfers = app(StockTransferService::class);
        $asked = ['to_store_id' => $this->floor->place($to)->id, 'product_id' => $this->floor->productId($product), 'quantity' => $pieces];

        return ($from === ShopFloor::WAREHOUSE
            ? $transfers->createForAdmin($this->floor->admin(), [...$asked, 'from_store_id' => $this->floor->place($from)->id])
            : $transfers->createForManager($this->floor->keeperOf($from), $asked))['id'];
    }

    /** At this part of the place's working day, this many days from now or on its first working day after it. */
    private function at(string $place, float $share, Closure $event, int $days = 0): void
    {
        $this->floor->timeline->at($this->floor->nextTime($place, CarbonImmutable::now()->addDays($days), $share), $event);
    }
}
