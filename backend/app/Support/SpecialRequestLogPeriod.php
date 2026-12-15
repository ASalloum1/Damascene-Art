<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use DateTimeInterface;
use InvalidArgumentException;

/**
 * A week or a calendar month of the admin's requests log (#263), in the site's time zone
 * (`config('app.site_timezone')`, Asia/Damascus). A week runs Saturday to Friday (owner,
 * 11 Dec 2026). Keys match the prototype's `?log-period=`: `2026-12` for a month,
 * `w2026-12-05` for the week starting Saturday 5 December.
 *
 * `start` is inclusive and `end` exclusive; compare stored UTC timestamps with
 * `startUtc()` / `endUtc()`.
 */
final class SpecialRequestLogPeriod
{
    public const UNITS = ['week', 'month'];

    private function __construct(
        public readonly string $unit,
        public readonly CarbonImmutable $start,
    ) {}

    /** The week or month containing `$instant`, as the site's calendar reads it. */
    public static function containing(DateTimeInterface $instant, string $unit): self
    {
        if (! in_array($unit, self::UNITS, true)) {
            throw new InvalidArgumentException("Unknown log period unit [{$unit}].");
        }
        $local = BusinessDay::containing($instant)->start;

        return new self($unit, $unit === 'month'
            ? $local->startOfMonth()
            : $local->startOfWeek(CarbonInterface::SATURDAY));
    }

    public static function current(string $unit = 'month'): self
    {
        return self::containing(CarbonImmutable::now(), $unit);
    }

    /** The period a key names, or null for a malformed key or a week key that is not a Saturday. */
    public static function fromKey(string $key): ?self
    {
        $timezone = BusinessDay::timezone();
        if (preg_match('/^(\d{4})-(\d{2})$/', $key, $month) === 1) {
            $start = CarbonImmutable::createFromFormat('!Y-m-d', "{$month[1]}-{$month[2]}-01", $timezone);
            $unit = 'month';
        } elseif (preg_match('/^w(\d{4}-\d{2}-\d{2})$/', $key, $week) === 1) {
            $start = CarbonImmutable::createFromFormat('!Y-m-d', $week[1], $timezone);
            $unit = 'week';
        } else {
            return null;
        }
        // createFromFormat rolls invalid dates over (2026-13 → 2027-01); a key must name itself.
        if ($start === false || ($unit === 'week' && $start->dayOfWeek !== CarbonInterface::SATURDAY)) {
            return null;
        }
        $period = new self($unit, $start);

        return $period->key() === $key ? $period : null;
    }

    public function key(): string
    {
        return $this->unit === 'month' ? $this->start->format('Y-m') : 'w'.$this->start->format('Y-m-d');
    }

    public function end(): CarbonImmutable
    {
        return $this->unit === 'month' ? $this->start->addMonthNoOverflow() : $this->start->addWeek();
    }

    /** Keep today in view for current periods, the last included day for older ones. */
    public function switchKey(): string
    {
        $anchor = $this->end()->subSecond()->min(CarbonImmutable::now());

        return self::containing($anchor, $this->unit === 'month' ? 'week' : 'month')->key();
    }

    public function shift(int $steps): self
    {
        return new self($this->unit, $this->unit === 'month'
            ? $this->start->addMonthsNoOverflow($steps)
            : $this->start->addWeeks($steps));
    }

    public function startUtc(): CarbonImmutable
    {
        return $this->start->utc();
    }

    public function endUtc(): CarbonImmutable
    {
        return $this->end()->utc();
    }

    /** Whether the stored (UTC) instant falls in this period. */
    public function contains(?DateTimeInterface $instant): bool
    {
        if ($instant === null) {
            return false;
        }
        $ms = CarbonImmutable::instance($instant);

        return $ms->gte($this->startUtc()) && $ms->lt($this->endUtc());
    }

    public function isCurrent(): bool
    {
        return $this->key() === self::current($this->unit)->key();
    }

    public function isAfterCurrent(): bool
    {
        return $this->start->gt(self::current($this->unit)->start);
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return [
            'unit' => $this->unit,
            'key' => $this->key(),
            'start' => $this->start->toIso8601String(),
            'end' => $this->end()->toIso8601String(),
            'current' => $this->isCurrent(),
        ];
    }
}
