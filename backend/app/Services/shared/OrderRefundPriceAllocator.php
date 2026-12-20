<?php

namespace App\Services\shared;

use InvalidArgumentException;

class OrderRefundPriceAllocator
{
    /**
     * @param  list<array{line_id: int, quantity: int, unit_price: string|int|float}>  $lines
     * @return array<int, list<string>> Refundable unit amounts keyed by purchase line ID.
     */
    public function allocate(array $lines, string|int|float $netMerchandiseTotal): array
    {
        return $this->distribute($lines, $netMerchandiseTotal, false);
    }

    public function allocatePos(array $lines, string $total): array
    {
        return $this->distribute($lines, $total, true);
    }

    private function distribute(array $lines, string|int|float $netMerchandiseTotal, bool $negotiated): array
    {
        $netCents = $this->toCents($netMerchandiseTotal);
        $units = [];

        usort($lines, fn (array $left, array $right): int => (int) $left['line_id'] <=> (int) $right['line_id']);

        foreach ($lines as $line) {
            $lineId = (int) $line['line_id'];
            $quantity = (int) $line['quantity'];
            $grossUnitCents = $this->toCents($line['unit_price']);

            if ($lineId < 1 || $quantity < 1 || $grossUnitCents < 0) {
                throw new InvalidArgumentException('Order refund allocation needs a valid line, quantity, and unit amount.');
            }

            for ($ordinal = 1; $ordinal <= $quantity; $ordinal++) {
                $units[] = [
                    'line_id' => $lineId,
                    'unit_ordinal' => $ordinal,
                    'gross_cents' => $grossUnitCents,
                    'refundable_cents' => 0,
                    'remainder' => 0,
                ];
            }
        }

        $grossTotalCents = array_sum(array_column($units, 'gross_cents'));

        if ($netCents < 0 || (! $negotiated && $netCents > $grossTotalCents)) {
            throw new InvalidArgumentException('Saved net merchandise total must be between zero and the saved gross unit total.');
        }

        // A manual till total can be positive even when every unit was priced at zero.
        if ($negotiated && $grossTotalCents === 0 && $netCents > 0) {
            $grossTotalCents = count($units);
            foreach ($units as &$unit) {
                $unit['gross_cents'] = 1;
            }
            unset($unit);
        }

        if ($grossTotalCents === 0) {
            if ($netCents !== 0) {
                throw new InvalidArgumentException('A positive net total cannot be allocated across zero-priced units.');
            }

            return $this->formatUnits($units);
        }

        $allocatedCents = 0;
        foreach ($units as &$unit) {
            [$unit['refundable_cents'], $unit['remainder']] = $this->multiplyDivide(
                $netCents,
                $unit['gross_cents'],
                $grossTotalCents,
            );
            $allocatedCents += $unit['refundable_cents'];
        }
        unset($unit);

        $remainingCents = $netCents - $allocatedCents;
        $remainderOrder = array_keys($units);
        usort($remainderOrder, function (int $left, int $right) use ($units): int {
            $remainder = $units[$right]['remainder'] <=> $units[$left]['remainder'];
            if ($remainder !== 0) {
                return $remainder;
            }

            $line = $units[$left]['line_id'] <=> $units[$right]['line_id'];

            return $line !== 0 ? $line : $units[$left]['unit_ordinal'] <=> $units[$right]['unit_ordinal'];
        });

        for ($index = 0; $index < $remainingCents; $index++) {
            $units[$remainderOrder[$index]]['refundable_cents']++;
        }

        return $this->formatUnits($units);
    }

    private function toCents(string|int|float $amount): int
    {
        $value = trim((string) $amount);
        if (! preg_match('/^(-?)(\d+)(?:\.(\d{1,2}))?$/', $value, $matches)) {
            throw new InvalidArgumentException('Order refund amounts must use at most two decimal places.');
        }

        $whole = (int) $matches[2];
        if ($whole > intdiv(PHP_INT_MAX - 99, 100)) {
            throw new InvalidArgumentException('Order refund amounts exceed the supported range.');
        }

        $cents = $whole * 100 + (int) str_pad($matches[3] ?? '', 2, '0');

        return ($matches[1] ?? '') === '-' ? -$cents : $cents;
    }

    /** @return array{0: int, 1: int} quotient and remainder without overflowing a*b */
    private function multiplyDivide(int $a, int $b, int $divisor): array
    {
        $quotient = 0;
        $remainder = 0;

        foreach (str_split(decbin($b)) as $bit) {
            $doubledRemainder = $remainder * 2;
            $quotient = $quotient * 2 + intdiv($doubledRemainder, $divisor);
            $remainder = $doubledRemainder % $divisor;

            if ($bit === '1') {
                $addedRemainder = $remainder + $a;
                $quotient += intdiv($addedRemainder, $divisor);
                $remainder = $addedRemainder % $divisor;
            }
        }

        return [$quotient, $remainder];
    }

    /**
     * @param  list<array{line_id: int, unit_ordinal: int, gross_cents: int, refundable_cents: int, remainder: int}>  $units
     * @return array<int, list<string>>
     */
    private function formatUnits(array $units): array
    {
        usort($units, fn (array $left, array $right): int => [$left['line_id'], $left['unit_ordinal']] <=> [$right['line_id'], $right['unit_ordinal']]);

        $prices = [];
        foreach ($units as $unit) {
            $prices[$unit['line_id']][] = intdiv($unit['refundable_cents'], 100).'.'.str_pad((string) ($unit['refundable_cents'] % 100), 2, '0', STR_PAD_LEFT);
        }

        return $prices;
    }
}
