<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Http\Requests\Auth\CustomerPasswordResetRequest;
use App\Services\Auth\CustomerPasswordResetService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CustomerPasswordResetController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(private readonly CustomerPasswordResetService $passwords) {}

    public function requestLink(Request $request): JsonResponse
    {
        $email = $this->validateApiRequest($request, ['email' => CustomerAccountRequest::EMAIL])['email'];

        return $this->handleRequestFailure(function () use ($request, $email): JsonResponse {
            $this->passwords->requestLink($email, $request->getPreferredLanguage(['ar', 'en']));

            return response()->json(['message' => CustomerRegisterController::CHECK_EMAIL], 202);
        }, 'Unable to send the email right now.', 'CustomerPasswordResetController.requestLink');
    }

    /** The page asks when it opens, so that nobody types a new password for a link that is over. */
    public function check(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->passwords->works(self::link($request)) ? response()->json(null, 204) : self::linkIsOver(),
            'Unable to check the link right now.',
            'CustomerPasswordResetController.check',
        );
    }

    /** A refused password never gets as far as the link, so it does not use the link up. */
    public function reset(CustomerPasswordResetRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->passwords->reset(self::link($request), $request->validated('password'))
                ? response()->json(['message' => 'Password updated successfully.'])
                : self::linkIsOver(),
            'Unable to update password right now.',
            'CustomerPasswordResetController.reset',
        );
    }

    private static function link(Request $request): string
    {
        $token = $request->input('token');

        return is_string($token) ? $token : '';
    }

    /** One answer for an expired, used or replaced link: the broker does not tell them apart. */
    private static function linkIsOver(): JsonResponse
    {
        return response()->json(['message' => 'This link does not work any more.', 'code' => 'link_invalid'], 410);
    }
}
