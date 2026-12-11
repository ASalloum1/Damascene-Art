<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Models\SpecialOrder;
use App\Support\SpecialOrderPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The admin's board of custom orders and wholesale requests (spec #245, #258).
 * Admin only: routes/Admin.php sits behind `actor:admin`, so the online and
 * branch managers get 403. Stage changes, the decision and messaging come in
 * #260 and #262.
 */
class SpecialRequestController extends Controller
{
    public function index(): JsonResponse
    {
        return $this->handleRequestFailure(function (): JsonResponse {
            $requests = SpecialOrder::query()
                ->with(SpecialOrderPresenter::RELATIONS)
                ->latest('id')
                ->get()
                ->map(fn (SpecialOrder $order): array => SpecialOrderPresenter::forAdmin($order))
                ->values();

            return response()->json([
                'message' => 'Special requests retrieved successfully.',
                'data' => ['requests' => $requests],
            ]);
        }, 'Unable to retrieve special requests right now.', 'Special requests index failed.');
    }

    public function show(SpecialOrder $specialOrder): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => $this->respondWith($specialOrder),
            'Unable to retrieve the special request right now.', 'Special request show failed.');
    }

    /** `{read: bool}`: opening a request reads it; «تحديد كغير مقروء» unreads it. */
    public function markRead(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['read' => ['required', 'boolean']]);

        return $this->handleRequestFailure(function () use ($specialOrder, $data): JsonResponse {
            $specialOrder->forceFill(['is_read' => (bool) $data['read']])->save();

            return $this->respondWith($specialOrder);
        }, 'Unable to update the special request right now.', 'Special request read update failed.');
    }

    private function respondWith(SpecialOrder $specialOrder): JsonResponse
    {
        return response()->json([
            'message' => 'Special request retrieved successfully.',
            'data' => ['request' => SpecialOrderPresenter::forAdmin($specialOrder->load(SpecialOrderPresenter::RELATIONS))],
        ]);
    }
}
