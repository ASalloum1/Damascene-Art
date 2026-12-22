<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Services\Auth\CustomerEmailChangeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class CustomerEmailChangeController extends Controller
{
    public function __construct(private readonly CustomerEmailChangeService $emailChange) {}

    /** The page behind the emailed link sends this. Opening the link itself changes nothing. */
    public function confirm(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $token = $request->input('token');
            $visitor = Auth::guard($request->attributes->get('portal.scope'))->user();
            $status = $this->emailChange->confirm(is_string($token) ? $token : '', $visitor);

            return match ($status) {
                CustomerEmailChangeService::EXPIRED => response()->json(['message' => 'This link has expired.', 'code' => $status], 410),
                CustomerEmailChangeService::INVALID => response()->json(['message' => 'This link does not work.', 'code' => $status], 410),
                CustomerEmailChangeService::OTHER_ACCOUNT => response()->json(['message' => 'This link belongs to another account.', 'code' => $status], 409),
                // Only who reads the emails of this address has the link, so nobody else learns this.
                CustomerEmailChangeService::TAKEN => response()->json(['message' => 'Another account uses this email.', 'code' => $status], 409),
                default => response()->json(['data' => ['status' => $status]]),
            };
        }, 'Unable to confirm the email right now.', 'CustomerEmailChangeController.confirm');
    }
}
