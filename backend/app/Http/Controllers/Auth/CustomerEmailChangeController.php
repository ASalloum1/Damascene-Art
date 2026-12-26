<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Concerns\AnswersForEmailedLinks;
use App\Http\Controllers\Controller;
use App\Models\OneTimeLink;
use App\Services\Auth\CustomerEmailChangeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class CustomerEmailChangeController extends Controller
{
    use AnswersForEmailedLinks;

    public function __construct(private readonly CustomerEmailChangeService $emailChange) {}

    /** The page behind the emailed link sends this. Opening the link itself changes nothing. */
    public function confirm(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $visitor = Auth::guard($request->attributes->get('portal.scope'))->user();
            $status = $this->emailChange->confirm(self::token($request), $visitor);

            return match ($status) {
                OneTimeLink::EXPIRED => self::linkRefused($status, 'This link has expired.'),
                OneTimeLink::INVALID => self::linkRefused($status, 'This link does not work.'),
                CustomerEmailChangeService::OTHER_ACCOUNT => response()->json(['message' => 'This link belongs to another account.', 'code' => $status], 409),
                // Only who reads the emails of this address has the link, so nobody else learns this.
                CustomerEmailChangeService::TAKEN => response()->json(['message' => 'Another account uses this email.', 'code' => $status], 409),
                default => response()->json(['data' => [
                    /** @var 'confirmed'|'already_confirmed' */
                    'status' => $status,
                ]]),
            };
        }, 'Unable to confirm the email right now.', 'CustomerEmailChangeController.confirm');
    }
}
