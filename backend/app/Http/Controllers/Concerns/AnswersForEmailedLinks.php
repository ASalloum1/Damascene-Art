<?php

namespace App\Http\Controllers\Concerns;

use App\Http\Controllers\Auth\CustomerRegisterController;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Models\OneTimeLink;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** What the controllers of the links in account emails share (ADR 0055). */
trait AnswersForEmailedLinks
{
    use ValidatesApiRequests;

    /**
     * "Send me a link": the same answer for every address.
     *
     * @param  callable(string, string): void  $send  gets the address and the language of the site
     */
    private function sendLink(Request $request, callable $send, string $operation): JsonResponse
    {
        $email = $this->validateApiRequest($request, ['email' => CustomerAccountRequest::EMAIL])['email'];

        return $this->handleRequestFailure(function () use ($request, $email, $send): JsonResponse {
            $send($email, $request->getPreferredLanguage(['ar', 'en']));

            return response()->json(['message' => CustomerRegisterController::CHECK_EMAIL], 202);
        }, 'Unable to send the email right now.', $operation);
    }

    /** The token that the page behind a link sends. Anything but text becomes an empty one, which no link has. */
    private static function token(Request $request): string
    {
        $token = $request->input('token');

        return is_string($token) ? $token : '';
    }

    /** @param  OneTimeLink::EXPIRED|OneTimeLink::INVALID  $code */
    private static function linkRefused(string $code, string $message): JsonResponse
    {
        return response()->json(['message' => $message, 'code' => $code], 410);
    }
}
