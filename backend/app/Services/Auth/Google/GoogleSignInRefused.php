<?php

namespace App\Services\Auth\Google;

use RuntimeException;

/** A sign-in with Google that cannot go on. The pages show their own text for each code. */
class GoogleSignInRefused extends RuntimeException
{
    /** The site has no Google keys, or only one of the two. */
    public const OFF = 'google_sign_in_off';

    /** Used before, too old, or started in another browser. */
    public const EXPIRED = 'google_sign_in_expired';

    public const EMAIL_UNVERIFIED = 'google_email_unverified';

    /** Google did not answer in time, or its answer cannot be trusted. */
    public const UNAVAILABLE = 'google_unavailable';

    /** @param  self::*  $reason */
    public function __construct(public readonly string $reason)
    {
        parent::__construct($reason);
    }
}
