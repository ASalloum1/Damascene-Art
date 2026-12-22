<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Services\Auth\CustomerActivationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CustomerActivationController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(private readonly CustomerActivationService $activation) {}

    public function requestLink(Request $request): JsonResponse
    {
        $email = $this->validateApiRequest($request, ['email' => CustomerAccountRequest::EMAIL])['email'];

        return $this->handleRequestFailure(function () use ($request, $email): JsonResponse {
            $this->activation->requestLink($email, $request->getPreferredLanguage(['ar', 'en']));

            return response()->json(['message' => CustomerRegisterController::CHECK_EMAIL], 202);
        }, 'Unable to send the email right now.', 'CustomerActivationController.requestLink');
    }

    /** The activation page sends this. Opening the link itself changes nothing. */
    public function activate(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $token = $request->input('token');
            $status = $this->activation->activate(is_string($token) ? $token : '');

            return match ($status) {
                CustomerActivationService::EXPIRED => response()->json(['message' => 'This link has expired.', 'code' => $status], 410),
                CustomerActivationService::INVALID => response()->json(['message' => 'This link does not work.', 'code' => $status], 410),
                default => response()->json(['data' => ['status' => $status]]),
            };
        }, 'Unable to activate the account right now.', 'CustomerActivationController.activate');
    }
}
