<?php

namespace App\Support;

/**
 * The colours of the store's emails, the paper receipt of the new customer site (ADR 0054). Gmail and Outlook do not
 * read declared CSS variables (https://www.caniemail.com/features/css-variables/), so a view takes them from here.
 * frontend/shared/palette.test.mjs checks that the words can be read. resources/email/draw.mjs draws with them too.
 */
final class EmailColors
{
    /** What the receipt lies on. */
    public const PAGE = '#E8E3DC';

    /** The paper of the receipt. */
    public const SHEET = '#FDF9F4';

    /** Titles, names, amounts and links. */
    public const INK = '#361418';

    /** All other words. */
    public const INK_SOFT = '#5E4042';

    /** The dashed lines between the parts. */
    public const DASH = '#A08E88';

    public const BUTTON = '#46191F';

    public const ON_BUTTON = '#F6F1E9';

    /** What a coupon takes off. */
    public const SAVING = '#1D6A42';
}
