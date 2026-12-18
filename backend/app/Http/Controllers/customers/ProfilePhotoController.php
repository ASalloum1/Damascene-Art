<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProfilePhotoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «حسابي»: the signed-in customer uploads, replaces or removes their profile photo (#253). */
class ProfilePhotoController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly CustomerPortalService $customerPortalService,
        private readonly ProfilePhotoService $profilePhotoService,
    ) {}

    public function store(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $this->validateApiRequest($request, ['photo' => ProfilePhotoService::rules()]);
            $this->profilePhotoService->replace($request->user(), $request->file('photo'));

            return $this->profileResponse($request, 'Profile photo updated successfully.');
        }, 'Unable to update your profile photo right now.', 'ProfilePhotoController.store', translateHttpExceptions: true);
    }

    public function destroy(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $this->profilePhotoService->remove($request->user());

            return $this->profileResponse($request, 'Profile photo removed successfully.');
        }, 'Unable to remove your profile photo right now.', 'ProfilePhotoController.destroy');
    }

    private function profileResponse(Request $request, string $message): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'message' => $message,
            'data' => [
                'profile' => ProfilePhotoService::withPhoto($this->customerPortalService->profile($user->customer), $user),
                'profile_photo_limits' => ProfilePhotoService::limits(),
            ],
        ]);
    }
}
