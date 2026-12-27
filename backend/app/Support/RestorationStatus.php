<?php

namespace App\Support;

/** Where the restoration of a picture stands (#414). */
enum RestorationStatus: string
{
    /** Waits for its turn. */
    case Queued = 'queued';

    /** The engine works on it. */
    case Processing = 'processing';

    /** The engine did not find the box: the customer points at its corners. */
    case NeedsCorners = 'needs_corners';

    case Ready = 'ready';

    /** This photo or this damage cannot be restored; `reason` says which. */
    case Rejected = 'rejected';

    /** Our fault, not the photo's: the customer can repeat it, and that is not counted. */
    case Failed = 'failed';

    /** One of these at a time per customer; the unique index in the migration names the same two. */
    public const IN_PREPARATION = [self::Queued, self::Processing];
}
