<?php

namespace App\Http\Controllers\customers;

use App\Exceptions\RestorationRefused;
use App\Http\Controllers\Controller;
use App\Models\Restoration;
use App\Services\restorations\RestorationPictures;
use App\Services\restorations\RestorationService;
use App\Support\RestorationPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

/** The signed-in customer's restorations of broken mosaic boxes (#414, ADR 0060). */
class RestorationController extends Controller
{
    public function __construct(
        private readonly RestorationService $restorations,
        private readonly RestorationPictures $pictures,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $customer = $request->user()->customer;

            return response()->json([
                'message' => 'Restorations retrieved successfully.',
                'data' => [
                    'restorations' => $this->restorations->listFor($customer)->map(RestorationPresenter::forOwner(...))->all(),
                    'limits' => $this->restorations->limits($customer),
                ],
            ]);
        }, 'Unable to retrieve your restorations right now.', 'RestorationController.index');
    }

    public function show(Request $request, int $restoration): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->answer('Restoration retrieved successfully.', $this->restorations->show($request->user()->customer, $restoration)),
            'Unable to retrieve this restoration right now.', 'RestorationController.show', context: ['restoration_id' => $restoration],
        );
    }

    /** The answer does not wait for the engine: 202, and the picture has its place in the line. */
    public function store(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->answer('Restoration accepted.', $this->restorations->send(
                $request->user()->customer, $request->file('photo'), $request->file('mask'),
            ), 202),
            'Unable to take this picture right now.', 'RestorationController.store',
        );
    }

    public function corners(Request $request, int $restoration): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->answer('Corners accepted.', $this->restorations->giveCorners($request->user()->customer, $restoration, $request->input('corners')), 202),
            'Unable to take these corners right now.', 'RestorationController.corners', context: ['restoration_id' => $restoration],
        );
    }

    public function retry(Request $request, int $restoration): JsonResponse
    {
        return $this->handleRequestFailure(
            fn (): JsonResponse => $this->answer('Restoration accepted again.', $this->restorations->retry($request->user()->customer, $restoration), 202),
            'Unable to repeat this picture right now.', 'RestorationController.retry', context: ['restoration_id' => $restoration],
        );
    }

    public function destroy(Request $request, int $restoration): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $restoration): JsonResponse {
            $this->restorations->delete($request->user()->customer, $restoration);

            return response()->json(['message' => 'Restoration deleted.']);
        }, 'Unable to delete this picture right now.', 'RestorationController.destroy', context: ['restoration_id' => $restoration]);
    }

    /** Only its owner gets a picture, through this session; there is no public address. */
    public function picture(Request $request, int $restoration, string $kind): Response
    {
        $path = $this->pictures->path($this->restorations->findFor($request->user()->customer, $restoration), $kind);
        if ($path === null || ! Storage::disk('local')->exists($path)) {
            throw new RestorationRefused('not_found', 404);
        }

        // BootstrapPortalSession keeps it out of every cache, like all of the customer's answers.
        return Storage::disk('local')->response($path, headers: ['X-Content-Type-Options' => 'nosniff']);
    }

    private function answer(string $message, Restoration $restoration, int $status = 200): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'data' => ['restoration' => RestorationPresenter::forOwner($restoration)],
        ], $status);
    }
}
