<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Concerns\AnswersForEmailedLinks;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerPasswordResetRequest;
use App\Http\Requests\Auth\EmailedLinkRequest;
use App\Models\OneTimeLink;
use App\Services\Auth\AccountEmailLimit;
use App\Services\Auth\CustomerPasswordResetService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CustomerPasswordResetController extends Controller
{
    use AnswersForEmailedLinks;

    public function __construct(private readonly CustomerPasswordResetService $passwords) {}

    public function requestLink(EmailedLinkRequest $request): JsonResponse
    {
        return $this->sendLink($request, $this->passwords->requestLink(...), 'CustomerPasswordResetController.requestLink');
    }

    /**
     * «حسابي» asks for the link of the account that is signed in, and for no other: the request names no
     * address. Its reader owns the inbox, so past the limit the answer says that nothing was sent (ADR 0057).
     */
    public function requestOwnLink(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->passwords->sendLinkTo($request->user(), $request->getPreferredLanguage(['ar', 'en']))
                ? response()->json(['message' => CustomerRegisterController::CHECK_EMAIL], 202)
                : response()->json(['error_code' => 'rate_limited', 'message' => AccountEmailLimit::TOO_MANY], 429),
            'Unable to send the email right now.',
            'CustomerPasswordResetController.requestOwnLink',
        );
    }

    /** The page asks when it opens, so that nobody types a new password for a link that is over. */
    public function check(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->passwords->works(self::token($request)) ? response()->json(null, 204) : self::linkIsOver(),
            'Unable to check the link right now.',
            'CustomerPasswordResetController.check',
        );
    }

    /** A refused password never gets as far as the link, so it does not use the link up. */
    public function reset(CustomerPasswordResetRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->passwords->reset(self::token($request), $request->validated('password'))
                ? response()->json(['message' => 'Password updated successfully.'])
                : self::linkIsOver(),
            'Unable to update password right now.',
            'CustomerPasswordResetController.reset',
        );
    }

    /** One answer for an expired, used or replaced link: the broker does not tell them apart. */
    private static function linkIsOver(): JsonResponse
    {
        return self::linkRefused(OneTimeLink::INVALID, 'This link does not work any more.');
    }
}
