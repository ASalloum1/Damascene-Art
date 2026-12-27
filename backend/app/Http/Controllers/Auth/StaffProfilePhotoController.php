<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\ProfilePhotoRequest;
use App\Services\customers\ProfilePhotoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** A staff member uploads, replaces or removes their own photo, under the same rule as a customer's (#253, #404). */
class StaffProfilePhotoController extends Controller
{
    public function __construct(private readonly ProfilePhotoService $photos) {}

    public function store(ProfilePhotoRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $this->photos->replace($request->user(), $request->file('photo'));

            return $this->answer($request, 'Profile photo updated successfully.');
        }, 'Unable to update your profile photo right now.', 'StaffProfilePhotoController.store', translateHttpExceptions: true);
    }

    public function destroy(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $this->photos->remove($request->user());

            return $this->answer($request, 'Profile photo removed successfully.');
        }, 'Unable to remove your profile photo right now.', 'StaffProfilePhotoController.destroy');
    }

    private function answer(Request $request, string $message): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'data' => ['profile_photo_url' => ProfilePhotoService::url($request->user())],
        ]);
    }
}
