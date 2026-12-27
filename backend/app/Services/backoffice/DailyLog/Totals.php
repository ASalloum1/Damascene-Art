<?php

namespace App\Services\backoffice\DailyLog;

use Illuminate\Support\Collection;

/** The day's money by section, so that no screen adds amounts up again. Only entries with an `amount` count (#348). */
final class Totals
{
    /**
     * @param  array<int, array<string, mixed>>  $entries
     * @return array{sales: array{in: string, out: string, kinds: array<int, array{type: string, amount: string}>}, expenses: array{out: string, kinds: array<int, array{type: string, amount: string}>}}
     */
    public static function of(array $entries): array
    {
        $entries = collect($entries);
        $sold = $entries->whereIn('type', ['pos_sale', 'online_sale']);
        $returned = $entries->whereIn('type', ['pos_return', 'online_return']);
        $spent = $entries->where('type', 'expense');

        return [
            'sales' => [
                'in' => self::sum($sold),
                'out' => self::sum($returned),
                'kinds' => self::kinds($sold->concat($returned), 'type'),
            ],
            'expenses' => ['out' => self::sum($spent), 'kinds' => self::kinds($spent, 'category')],
        ];
    }

    /** @return list<array{type: string, amount: string}> */
    private static function kinds(Collection $entries, string $key): array
    {
        return $entries->groupBy($key)
            ->map(fn (Collection $rows, string $type) => ['type' => $type, 'amount' => self::sum($rows)])
            ->sortKeys()->values()->all();
    }

    private static function sum(Collection $entries): string
    {
        $cents = $entries->sum(fn (array $entry): int => (int) round((float) $entry['amount'] * 100));

        return number_format($cents / 100, 2, '.', '');
    }
}
