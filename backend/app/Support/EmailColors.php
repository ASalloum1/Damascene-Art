<?php

namespace App\Support;

/**
 * The colours of the store's emails: the light values of frontend/shared/palette.css (ADR 0053).
 * Email programs do not read CSS variables, so this is the one copy.
 */
final class EmailColors
{
    public const NAVY = '#1A1F3A';

    public const NAVY_MID = '#2D3460';

    public const GOLD = '#C8A45A';

    public const GOLD_LIGHT = '#E8D5A3';

    /** Gold as text on a light background. */
    public const GOLD_DARK = '#7F5A1A';

    public const CREAM = '#FFF8F0';

    public const CREAM_DARK = '#F5EDE0';

    public const BAND = '#F8F2E7';

    public const LINE = '#E5D9C4';

    public const LINE_STRONG = '#D3C1A3';

    public const WHITE = '#FFFFFF';

    public const TEXT = '#3D3830';

    public const TEXT_SOFT = '#665E57';

    public const GREEN = '#1D6A42';
}
