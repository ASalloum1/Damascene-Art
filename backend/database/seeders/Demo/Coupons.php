<?php

namespace Database\Seeders\Demo;

use App\Models\Coupon;
use App\Models\SpecialCoupon;
use App\Services\backoffice\BackofficeService;
use Carbon\CarbonImmutable;

/** The discount codes of database/demo/coupons.php: the admin writes them, switches them on and off with the seasons, and gives a few customers their own. */
final readonly class Coupons
{
    /** @var array{public: list<array<string, mixed>>, personal: list<array<string, mixed>>} */
    private array $coupons;

    public function __construct(private ShopFloor $floor, private Customers $customers)
    {
        $this->coupons = require database_path('demo/coupons.php');
    }

    public function plan(): void
    {
        foreach ($this->coupons['public'] as $coupon) {
            if (! isset($coupon['on'])) {
                $day = array_key_exists('on', $coupon) ? $this->floor->calendar->daysAgo(2) : $this->floor->calendar->firstDay;
                $this->floor->at(ShopFloor::WAREHOUSE, $this->floor->workingDayBefore(ShopFloor::WAREHOUSE, $day), 0.02, fn () => $this->create('public', $coupon, isActive: ! array_key_exists('on', $coupon)));

                continue;
            }
            // Only the last season is told: the code of an earlier one is not in the shop any more.
            [$on, $off] = $this->lastSeason($coupon['on'], $coupon['off']);
            $this->floor->at(ShopFloor::WAREHOUSE, $this->floor->workingDayBefore(ShopFloor::WAREHOUSE, $on), 0.02, function () use ($coupon, $off): void {
                $id = $this->create('public', $coupon, isActive: true);
                $this->floor->at(ShopFloor::WAREHOUSE, $this->floor->workingDay(ShopFloor::WAREHOUSE, $off), 0.02, fn () => $this->switchOff('public', $id));
            });
        }
        foreach ($this->coupons['personal'] as $coupon) {
            $this->floor->inOffice($coupon['days_ago'], 0.5, function () use ($coupon): void {
                $id = $this->create('vip', $coupon, isActive: true);
                if (isset($coupon['off'])) {
                    $this->floor->inOffice($coupon['off'], 0.5, fn () => $this->switchOff('vip', $id));
                }
            });
        }
    }

    /** The code somebody uses on the website, if any. */
    public function forOrder(int $customer, bool $isFirstOrder, Dice $dice): ?string
    {
        $own = array_find($this->coupons['personal'], fn (array $coupon): bool => $coupon['customer'] === $customer);
        if ($own !== null && SpecialCoupon::query()->where('code', $own['code'])->where('is_active', true)->exists()) {
            return $own['code'];
        }

        return $this->publicCode($isFirstOrder && $dice->happens(40) ? ['first order'] : ['website', 'everywhere'], $isFirstOrder ? 12 : 16, $dice);
    }

    /** The code a customer of a branch says at the till, if any. */
    public function forSale(Dice $dice): ?string
    {
        return $this->publicCode(['branches', 'everywhere'], 9, $dice);
    }

    /** @param non-empty-list<string> $where */
    private function publicCode(array $where, int $percent, Dice $dice): ?string
    {
        $known = array_column(array_filter($this->coupons['public'], fn (array $coupon): bool => in_array($coupon['where'], $where, true)), 'code');
        if ($where !== ['first order'] && ! $dice->happens($percent)) {
            return null;
        }
        $active = Coupon::query()->whereIn('code', $known)->where('is_active', true)->orderBy('id')->pluck('code')->all();

        return $active === [] ? null : $dice->pick($active);
    }

    /**
     * @param  string|array{string, int}  $on
     * @param  string|array{string, int}  $off
     * @return array{CarbonImmutable, CarbonImmutable}
     */
    private function lastSeason(string|array $on, string|array $off): array
    {
        $calendar = $this->floor->calendar;
        $seasons = array_map(fn (int $index): array => [$this->daysOf($on)[$index], $this->daysOf($off)[$index]], array_keys($this->daysOf($on)));

        return array_find(array_reverse($seasons), fn (array $season): bool => $season[0] < $calendar->today);
    }

    /**
     * @param  string|array{string, int}  $day
     * @return list<CarbonImmutable> the day in each year
     */
    private function daysOf(string|array $day): array
    {
        $calendar = $this->floor->calendar;
        if (is_array($day)) {
            return array_map(fn (string $feast): CarbonImmutable => CarbonImmutable::parse($feast, $calendar->today->timezone)->addDays($day[1]), $this->floor->plan->feasts[$day[0]]);
        }

        return array_map(fn (int $year): CarbonImmutable => CarbonImmutable::parse("{$year}-{$day}", $calendar->today->timezone), range($calendar->firstDay->year, $calendar->today->year));
    }

    /** @param array<string, mixed> $coupon */
    private function create(string $audience, array $coupon, bool $isActive): int
    {
        return app(BackofficeService::class)->createCoupon($this->floor->admin()->admin, [
            ...array_intersect_key($coupon, ['code' => true, 'name' => true, 'type' => true, 'value' => true]), 'audience' => $audience, 'is_active' => $isActive,
            ...($audience === 'vip' ? ['customer_ids' => [$this->customers->get($coupon['customer'])->id]] : []),
        ], $this->floor->admin())['id'];
    }

    private function switchOff(string $audience, int $id): void
    {
        app(BackofficeService::class)->updateCoupon($audience, $id, ['is_active' => false], $this->floor->admin()->admin);
    }
}
