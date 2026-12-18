<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * A customer may return a purchase until the end of the third site-calendar day
 * after the day it started: delivery for an online order, the till confirmation for a branch sale.
 */
final class ReturnWindow
{
    public const DAYS = 3;

    private function __construct() {}

    /** The last instant, in UTC, at which a purchase that started at $start can still be returned. */
    public static function endsAt(CarbonInterface $start): CarbonImmutable
    {
        return BusinessDay::containing($start)->start->addDays(self::DAYS)->endOfDay()->utc();
    }

    public static function isOpen(CarbonInterface $start, ?CarbonInterface $now = null): bool
    {
        return CarbonImmutable::instance($now ?? CarbonImmutable::now())->lessThanOrEqualTo(self::endsAt($start));
    }

    /** The earliest start instant, in UTC, whose window is still open at $now. Lists of returnable purchases use it as their lower bound. */
    public static function opensFrom(?CarbonInterface $now = null): CarbonImmutable
    {
        return BusinessDay::containing($now ?? CarbonImmutable::now())->start->subDays(self::DAYS)->utc();
    }
}
