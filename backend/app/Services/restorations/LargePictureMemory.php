<?php

namespace App\Services\restorations;

/** Room for one phone photo of the largest size (UprightPhoto::MAX_PIXELS) while it is open. */
class LargePictureMemory
{
    private const NEEDED = '512M';

    /** Raises PHP's limit for this request alone, and never lowers it. */
    public static function allow(): void
    {
        $limit = ini_parse_quantity(ini_get('memory_limit'));
        if ($limit > 0 && $limit < ini_parse_quantity(self::NEEDED)) {
            ini_set('memory_limit', self::NEEDED);
        }
    }
}
