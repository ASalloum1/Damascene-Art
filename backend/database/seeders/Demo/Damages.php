<?php

namespace Database\Seeders\Demo;

use App\Models\DamagedInventoryUnit;
use App\Services\returns\DamagedInventoryService;
use Carbon\CarbonImmutable;

/** The pieces the branches take off their shelves because something happened to them, and those the workshops repair, wherever they were damaged. */
final readonly class Damages
{
    /** A piece leaves the shelf only when others stay on it. */
    private const LEAST_ON_SHELF = 4;

    /** The workshop takes the pieces of a branch once a month and keeps them this many days. */
    private const REPAIR_DAYS = 12;

    public function __construct(private ShopFloor $floor, private DamagedInventoryService $goods) {}

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        foreach ($calendar->months() as $month) {
            foreach ($this->floor->branches() as $number => $branch) {
                $dice = new Dice("damages {$branch} {$month->format('Y-m')}");
                foreach (range(1, $dice->between(1, 2)) as $_) {
                    $day = $this->floor->workingDay($branch, $month->addDays($dice->between(1, 26)));
                    $this->floor->at($branch, $day, 0.3 + 0.6 * $dice->share(), fn () => $this->damage($branch, $dice));
                }
                $sent = $this->floor->workingDay($branch, $month->addDays(19 + $number));
                $this->floor->at($branch, $sent, 0.5, fn () => $this->sendToWorkshop($branch, $dice));
            }
        }
        $branch = $this->floor->openOn(0, 'salihiyah');
        $this->floor->atPlace($branch, 0, 0.45, fn () => $this->damage($branch, new Dice('accident of today')));
    }

    private function damage(string $branch, Dice $dice): void
    {
        $shelf = array_filter($this->floor->stock($branch), fn (int $pieces, string $product): bool => $pieces >= self::LEAST_ON_SHELF && ! $this->floor->plan->runsOut($product), ARRAY_FILTER_USE_BOTH);
        if ($shelf !== []) {
            $product = $dice->pick(array_keys($shelf));
            $this->goods->classifyInStoreDamage($this->floor->place($branch), $this->floor->keeperOf($branch), $this->floor->productId($product), 1, ...$dice->pick($this->floor->plan->mishapsOf($product)['accidents']));
        }
    }

    /** Most pieces come back as new, and the others stay on the list of the damaged ones. */
    private function sendToWorkshop(string $branch, Dice $dice): void
    {
        $place = $this->floor->place($branch);
        // Nobody repairs a product that ends.
        $ending = array_intersect_key($this->floor->productIds, array_filter($this->floor->plan->products, $this->floor->plan->runsOut(...), ARRAY_FILTER_USE_KEY));
        $units = DamagedInventoryUnit::query()->where('status', 'damaged')->where('classified_store_id', $place->id)->whereNotIn('product_id', $ending)->orderBy('id')->pluck('product_id', 'id');
        $back = $this->floor->nextTime($branch, CarbonImmutable::now()->addDays(self::REPAIR_DAYS), 0.3);
        $minutes = 0;
        foreach ($units as $unit => $productId) {
            if ($dice->happens(55)) {
                $words = $dice->pick($this->floor->plan->mishapsOf(array_search($productId, $this->floor->productIds, true))['repaired']);
                $this->floor->timeline->at($back->addMinutes($minutes++), fn () => $this->goods->receiveRepair($place, $this->floor->keeperOf($branch), $unit, $words));
            }
        }
    }
}
