<?php

namespace Database\Seeders;

use App\Models\InStoreSale;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Services\backoffice\ExpensesVendorsService;
use App\Services\returns\InStoreSaleReturnService;
use App\Services\treasury\FinancialReportService;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Database\Seeders\Concerns\RunsPreviewShop;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * Four months of sales in the two branches and the online store, for the owner's previews of the reports (#404): the
 * month that runs, and the three before it to compare with. Refunds, expenses and the weekly withdrawal of each till
 * go with them. Both staff E2E stacks run it only when OWNER_PREVIEW_SEED=1, before the busy day, so the numbers of the
 * invoices follow their dates.
 *
 * Every sale, return, expense and withdrawal goes through its real service with the clock set back. The stock that
 * these months sell is put on the shelves directly at the start, and what the busy day expects is left there at the end.
 */
class OwnerPreviewSeasonSeeder extends Seeder
{
    use RunsPreviewShop;

    private const MONTHS_BACK = 3;

    /** What a till keeps for change when the management takes its cash. */
    private const LEFT_IN_TILL = 500;

    /** Sales a day: Downtown grows, Coast had its season in the autumn. The busy day adds its own orders to the last month. */
    private const PACE = [
        'downtown' => [3.2, 3.7, 4.1, 4.8],
        'coast' => [3.0, 2.8, 2.5, 2.1],
        'online' => [2.0, 2.6, 3.2, 1.6],
    ];

    private const EXPENSES = [
        ['أكياس وعلب تغليف', 'supplies', 64], ['أجرة نقل بضاعة من المستودع', 'transport', 45],
        ['ضيافة وقهوة', 'misc', 18.5], ['بدل دوام إضافي', 'staff', 90], ['مواد تنظيف وتلميع الخشب', 'supplies', 27],
    ];

    public function run(): void
    {
        $this->openShop();
        $today = BusinessDay::today()->start;
        $first = $today->startOfMonth()->subMonths(self::MONTHS_BACK);
        $previous = Carbon::getTestNow();
        $this->fillShelves();
        try {
            for ($day = $first; $day->lessThan($today); $day = $day->addDay()) {
                $this->day($day, (int) $first->diffInMonths($day->startOfMonth()->addDay()));
            }
        } finally {
            $this->setClock($previous);
        }
        $this->emptyShelves();
        // Nobody left these messages unread for months.
        SystemNotification::query()->where('created_at', '<', $today->subDays(7)->utc())->update(['is_read' => true]);
        $this->command?->info('Owner preview: '.InStoreSale::query()->count().' sales at the counters and '.$this->placed.' online orders since '.$first->toDateString().'.');
    }

    private function day(CarbonImmutable $day, int $month): void
    {
        $seed = $day->dayOfYear;
        // The branches are closed on Fridays; a Thursday or a Saturday sells more.
        $branches = match ($day->dayOfWeek) {
            CarbonImmutable::FRIDAY => 0, CarbonImmutable::THURSDAY, CarbonImmutable::SATURDAY => 1.35, default => 0.95
        };
        $sales = [];
        foreach (['downtown' => $this->downtown, 'coast' => $this->coast] as $key => $store) {
            $count = $this->howMany(self::PACE[$key][$month] * $branches, "{$key}{$seed}");
            for ($sale = 0; $sale < $count; $sale++) {
                $sales[] = [$day->setTime(10 + intdiv($sale * 11, $count), $this->pick("{$key}{$seed}m{$sale}", 60)), $store, "{$key}{$seed}s{$sale}"];
            }
        }
        usort($sales, fn (array $left, array $right): int => $left[0] <=> $right[0]);
        $orders = $this->howMany(self::PACE['online'][$month], "online{$seed}");
        for ($order = 0; $order < $orders; $order++) {
            $this->order($day->setTime(9 + $this->pick("online{$seed}h{$order}", 13), $this->pick("online{$seed}m{$order}", 60)), $seed * 3 + $order, $this->pick("online{$seed}e{$order}", 14) === 0 ? 'cancelled' : 'completed');
        }
        foreach ($sales as [$time, $store, $name]) {
            $lines = [$this->pick("{$name}p", count(self::PRODUCTS)) => $this->pick("{$name}q", 5) === 0 ? 2 : 1];
            if ($this->pick("{$name}two", 3) === 0) {
                $lines[$this->pick("{$name}second", count(self::PRODUCTS))] = 1;
            }
            $sale = $this->sell($store, $time->utc(), $lines);
            if ($this->pick("{$name}back", 23) === 0) {
                $this->takeBack($store, $sale, $time->addMinutes(95));
            }
        }
        if ($day->day % 9 === 4 && $branches > 0) {
            foreach ([$this->downtown, $this->coast] as $index => $store) {
                [$description, $category, $amount] = self::EXPENSES[($seed + $index * 2) % count(self::EXPENSES)];
                $this->setClock($day->setTime(16, 10 + $index)->utc());
                app(ExpensesVendorsService::class)->createExpense($store, $store->manager->user, [
                    'request_key' => (string) Str::uuid(), 'description' => $description, 'category' => $category, 'amount' => $amount,
                ]);
            }
        }
        if ($day->isThursday()) {
            $this->collectCash($day->setTime(22, 30));
        }
    }

    /** One piece of the sale comes back the same evening. */
    private function takeBack(Store $store, InStoreSale $sale, CarbonImmutable $time): void
    {
        $this->setClock($time->utc());
        $returns = app(InStoreSaleReturnService::class);
        $draft = $returns->save($store, $store->manager->user, ['sale_id' => $sale->id, 'items' => [
            ['sale_item_id' => $sale->items->first()->id, 'unit_ordinal' => 1, 'outcome' => 'sellable'],
        ]], null);
        $returns->confirm($store, $store->manager->user, $draft['id'], 1);
    }

    private function collectCash(CarbonImmutable $time): void
    {
        $this->setClock($time->utc());
        $treasury = app(FinancialReportService::class);
        foreach (Store::query()->whereIn('id', [$this->downtown->id, $this->coast->id, $this->onlineManager->storeManager->store->id])->get() as $store) {
            $balance = $treasury->balanceCentsForStore($store->id) / 100;
            if ($balance <= self::LEFT_IN_TILL) {
                continue;
            }
            $treasury->withdraw($this->admin, [
                'store_id' => $store->id, 'mode' => 'partial', 'amount' => number_format($balance - self::LEFT_IN_TILL, 2, '.', ''),
                'expected_balance' => number_format($balance, 2, '.', ''), 'idempotency_key' => (string) Str::uuid(), 'note' => 'السحب الأسبوعي',
            ]);
        }
    }

    private function fillShelves(): void
    {
        foreach ($this->products as $product) {
            StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $this->downtown->id)->increment('quantity', 1000);
            StoreStockBalance::query()->updateOrCreate(['product_id' => $product->id, 'store_id' => $this->coast->id], ['quantity' => 1000]);
        }
    }

    private function emptyShelves(): void
    {
        foreach (self::PRODUCTS as $index => [, , , , , $quantity]) {
            $balance = fn (Store $store) => StoreStockBalance::query()->where('product_id', $this->products[$index]->id)->where('store_id', $store->id);
            $balance($this->downtown)->update(['quantity' => $quantity + 40]);
            $balance($this->coast)->update(['quantity' => 3 + $index % 7]);
        }
    }

    /** The average as a whole number of sales: the part after the point decides how often there is one more. */
    private function howMany(float $average, string $name): int
    {
        return (int) floor($average * (0.7 + $this->pick("{$name}size", 7) / 10) + $this->pick("{$name}more", 100) / 100);
    }

    /** The same number for the same name on every run, so two previews show the same shop. */
    private function pick(string $name, int $below): int
    {
        return crc32($name) % $below;
    }
}
