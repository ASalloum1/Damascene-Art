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

    private const ACCIDENTS = [
        ['handling_damage', 'سقطت أثناء ترتيب الرف.'],
        ['in_store_damage', 'خدش من زجاج الواجهة.'],
        ['other', 'بهت لون الخشب بقرب النافذة.'],
        ['handling_damage', 'انفصلت قطعة صدف أثناء التنظيف.'],
        ['in_store_damage', 'أسقطها طفل وهو يتفرّج.'],
        ['other', 'رطوبة من المكيّف على البطانة.'],
    ];

    public function __construct(private ShopFloor $floor, private DamagedInventoryService $goods) {}

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        foreach ($calendar->months() as $month) {
            foreach ($this->floor->branches() as $number => $branch) {
                $dice = new Dice("damages {$branch} {$month->format('Y-m')}");
                foreach (range(1, $dice->between(1, 2)) as $_) {
                    $day = $this->floor->workingDay($branch, $month->addDays($dice->between(1, 26)));
                    $accident = $dice->pick(self::ACCIDENTS);
                    $this->floor->timeline->at($calendar->during($day, 0.3 + 0.6 * $dice->share(), $this->floor->hoursOf($branch)), fn () => $this->damage($branch, $accident, $dice));
                }
                $sent = $this->floor->workingDay($branch, $month->addDays(19 + $number));
                $this->floor->timeline->at($calendar->during($sent, 0.5, $this->floor->hoursOf($branch)), fn () => $this->sendToWorkshop($branch, $dice));
            }
        }
        $branch = $this->floor->openOn(0, 'salihiyah');
        $this->floor->atPlace($branch, 0, 0.45, fn () => $this->damage($branch, self::ACCIDENTS[0], new Dice('accident of today')));
    }

    /** @param array{string, string} $accident */
    private function damage(string $branch, array $accident, Dice $dice): void
    {
        $shelf = array_filter($this->floor->stock($branch), fn (int $pieces, string $product): bool => $pieces >= self::LEAST_ON_SHELF && $this->floor->plan->products[$product]['ends'] === null, ARRAY_FILTER_USE_BOTH);
        if ($shelf !== []) {
            $this->goods->classifyInStoreDamage($this->floor->place($branch), $this->floor->keeperOf($branch), $this->floor->productId($dice->pick(array_keys($shelf))), 1, ...$accident);
        }
    }

    /** Most pieces come back as new, and the others stay on the list of the damaged ones. */
    private function sendToWorkshop(string $branch, Dice $dice): void
    {
        $place = $this->floor->place($branch);
        // Nobody repairs a product that ends.
        $ending = array_intersect_key($this->floor->productIds, array_filter($this->floor->plan->products, fn (array $entry): bool => $entry['ends'] !== null));
        $units = DamagedInventoryUnit::query()->where('status', 'damaged')->where('classified_store_id', $place->id)->whereNotIn('product_id', $ending)->orderBy('id')->pluck('id');
        $back = $this->floor->nextTime($branch, CarbonImmutable::now()->addDays(self::REPAIR_DAYS), 0.3);
        foreach ($units as $number => $unit) {
            if ($dice->happens(55)) {
                $this->floor->timeline->at($back->addMinutes($number), fn () => $this->goods->receiveRepair($place, $this->floor->keeperOf($branch), $unit, $dice->pick(['رجعت من الورشة كالجديدة.', 'لصقت الورشة الصدف ولمّعت الوجه.', null])));
            }
        }
    }
}
