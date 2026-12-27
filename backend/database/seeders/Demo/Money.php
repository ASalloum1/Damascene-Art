<?php

namespace Database\Seeders\Demo;

/** Money in the story is counted in cents, and the application's services take it as text. */
final class Money
{
    public static function text(int $cents): string
    {
        return sprintf('%s%d.%02d', $cents < 0 ? '-' : '', intdiv(abs($cents), 100), abs($cents) % 100);
    }
}
