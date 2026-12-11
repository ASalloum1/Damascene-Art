<?php

namespace App\Exceptions;

use Illuminate\Http\Exceptions\HttpResponseException;

/**
 * A stage change the special order's current stage does not allow (spec #245, #260).
 * It answers 409 with a `code`; the admin board shows its own Arabic or English text
 * for each code and never the message.
 */
class SpecialOrderTransitionRefused extends HttpResponseException
{
    /** Accept, reject, close or a follow-up stage on a request that was already decided. */
    public const REQUEST_DECIDED = 'request_decided';

    /** An execution step or a cancel on a request that is not «قيد التجهيز» or «تم الشحن». */
    public const NOT_IN_EXECUTION = 'request_not_in_execution';

    /** An execution step other than the next one: no skipping, no repeating. */
    public const STAGE_SKIPPED = 'stage_skipped';

    private const MESSAGES = [
        self::REQUEST_DECIDED => 'This request was already decided.',
        self::NOT_IN_EXECUTION => 'This request is not being executed.',
        self::STAGE_SKIPPED => 'Only the next execution step is allowed.',
    ];

    public function __construct(public readonly string $reason)
    {
        parent::__construct(response()->json([
            'message' => self::MESSAGES[$reason],
            'code' => $reason,
        ], 409));
    }
}
