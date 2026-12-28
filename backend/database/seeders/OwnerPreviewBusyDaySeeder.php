<?php

namespace Database\Seeders;

use App\Support\BusinessDay;
use Database\Seeders\Concerns\RunsPreviewShop;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

/**
 * A busy day for the owner's previews of the staff look (#404): a full product list for the point of
 * sale and enough orders, in every state, for a long orders list. Both staff E2E stacks run it after
 * their own seeders only when OWNER_PREVIEW_SEED=1; nothing else calls it, so E2E runs are unchanged.
 *
 * Every order goes through checkout, handoff, receipt, shipping, delivery, refusal or cancellation
 * like a real one, with the clock set back to its own time.
 */
class OwnerPreviewBusyDaySeeder extends Seeder
{
    use RunsPreviewShop;

    public function run(): void
    {
        $this->openShop();

        // Read once: every order moves the clock, and "today" would move with it.
        $today = Carbon::instance(BusinessDay::today()->start);
        $now = Carbon::now();
        $previous = Carbon::getTestNow();
        try {
            $this->seedEarlierDays($today);
            $this->seedSameDayLastWeek($today->copy()->subWeek());
            $this->seedToday($today, $now);
            $this->seedShopSales($today, $now);
        } finally {
            $this->setClock($previous);
        }
        $this->command?->info("Owner preview: {$this->placed} orders in every state.");
    }

    /** Three weeks behind us: most orders arrived, a few were cancelled or refused, the newest are on the way. */
    private function seedEarlierDays(Carbon $today): void
    {
        $endings = ['completed', 'completed', 'completed', 'cancelled', 'completed', 'completed', self::REFUSED, 'completed'];
        for ($index = 0; $index < 30; $index++) {
            $daysAgo = 21 - intdiv($index * 21, 30);
            $time = $today->copy()->subDays($daysAgo)->setTime(9 + ($index * 3) % 11, ($index * 17) % 60);
            $this->order($time, $index, $daysAgo <= 3 ? ['shipped', 'ready', 'shipped'][$index % 3] : $endings[$index % count($endings)]);
        }
    }

    /** A whole working day a week ago, online and in the shop: the homes compare today with it hour by hour. */
    private function seedSameDayLastWeek(Carbon $day): void
    {
        foreach ([2, 7, 8, 9, 10, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22] as $index => $hour) {
            $this->order($day->copy()->setTime($hour, ($index * 23) % 60), 60 + $index, 'completed');
        }
        $this->seedShopSales($day, $day->copy()->setTime(21, 0));
    }

    /** One sale at the counter for every hour the shop has been open. */
    private function seedShopSales(Carbon $day, Carbon $until): void
    {
        foreach (range(9, 20) as $index => $hour) {
            $time = $day->copy()->setTime($hour, ($index * 17 + 8) % 60);
            if ($time->greaterThan($until)) {
                return;
            }
            $this->sell($this->downtown, $time->utc(), [($index * 3 + $day->dayOfYear) % count($this->products) => 1]);
        }
    }

    /** From the start of the business day until now, in every state an order passes through. */
    private function seedToday(Carbon $start, Carbon $now): void
    {
        $minutes = max(40, (int) $start->diffInMinutes($now) - 5);
        $states = ['ready', 'cancelled', 'in_transit', 'reserved', 'ready', 'shortage', 'reserved', 'in_transit', 'reserved',
            'ready', 'reserved', 'reserved', 'in_transit', 'reserved', 'reserved', 'shortage', 'reserved', 'reserved', 'reserved', 'reserved'];
        foreach ($states as $index => $state) {
            $this->order($start->copy()->addMinutes(intdiv($minutes * ($index + 1), count($states) + 1)), 30 + $index, $state, step: 0);
        }
    }
}
