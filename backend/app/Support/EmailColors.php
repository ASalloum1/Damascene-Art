<?php

namespace App\Support;

/**
 * The colours of the store's emails. They are the light colours that the customer site had before its new
 * look (ADR 0066); the emails keep them until their own look is decided. Gmail and Outlook do not read declared
 * CSS variables (https://www.caniemail.com/features/css-variables/), so a view takes them from here.
 * frontend/shared/palette.test.mjs checks that the words can be read.
 */
final class EmailColors
{
    public const NAVY = '#1A1F3A';

    public const GOLD = '#C8A45A';

    public const GOLD_LIGHT = '#E8D5A3';

    /** Gold as text on a light background. */
    public const GOLD_DARK = '#7F5A1A';

    public const CREAM = '#FFF8F0';

    public const CREAM_DARK = '#F5EDE0';

    public const LINE = '#E5D9C4';

    public const WHITE = '#FFFFFF';

    public const TEXT = '#3D3830';

    public const TEXT_SOFT = '#665E57';

    public const GREEN = '#1D6A42';

    public const RED = '#B3261E';
}
