<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use DateTimeInterface;

/** Calendar arithmetic stays in site time. Only query bounds cross back into UTC. */
final readonly class BusinessDay
{
    private function __construct(public CarbonImmutable $start) {}

    public static function timezone(): string
    {
        return config('app.site_timezone');
    }

    public static function today(): self
    {
        return self::containing(CarbonImmutable::now());
    }

    public static function containing(DateTimeInterface $instant): self
    {
        return new self(CarbonImmutable::instance($instant)->setTimezone(self::timezone())->startOfDay());
    }

    public static function fromDate(string $date): self
    {
        return new self(CarbonImmutable::createFromFormat('!Y-m-d', $date, self::timezone()));
    }

    public function date(): string
    {
        return $this->start->toDateString();
    }

    public function startUtc(): CarbonImmutable
    {
        return $this->start->utc();
    }

    public function endUtc(): CarbonImmutable
    {
        return $this->start->addDay()->startOfDay()->utc();
    }
}
