<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Concerns\AnswersForEmailedLinks;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\EmailedLinkRequest;
use App\Models\OneTimeLink;
use App\Services\Auth\CustomerActivationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CustomerActivationController extends Controller
{
    use AnswersForEmailedLinks;

    public function __construct(private readonly CustomerActivationService $activation) {}

    public function requestLink(EmailedLinkRequest $request): JsonResponse
    {
        return $this->sendLink($request, $this->activation->requestLink(...), 'CustomerActivationController.requestLink');
    }

    /** The activation page sends this. Opening the link itself changes nothing. */
    public function activate(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $status = $this->activation->activate(self::token($request));

            return match ($status) {
                OneTimeLink::EXPIRED => self::linkRefused($status, 'This link has expired.'),
                OneTimeLink::INVALID => self::linkRefused($status, 'This link does not work.'),
                default => response()->json(['data' => [
                    /** @var 'activated'|'already_active' */
                    'status' => $status,
                ]]),
            };
        }, 'Unable to activate the account right now.', 'CustomerActivationController.activate');
    }
}
