<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Models\SpecialOrder;
use App\Services\messaging\SupportConversationService;
use App\Support\SpecialOrderPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The admin's board of custom orders and wholesale requests (spec #245, #258).
 * Admin only: routes/Admin.php sits behind `actor:admin`, so the online and
 * branch managers get 403. Stage changes and the decision come in #260. Each
 * request carries its site conversation with the customer (#262).
 */
class SpecialRequestController extends Controller
{
    public function __construct(private readonly SupportConversationService $conversations) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $orders = SpecialOrder::query()
                ->with(SpecialOrderPresenter::RELATIONS)
                ->latest('id')
                ->get();
            $linked = $this->conversations->conversationsLinkedTo($request->user(), 'special_order', $orders->modelKeys());
            $requests = $orders
                ->map(fn (SpecialOrder $order): array => SpecialOrderPresenter::forAdmin($order, $linked[$order->id] ?? null))
                ->values();

            return response()->json([
                'message' => 'Special requests retrieved successfully.',
                'data' => ['requests' => $requests],
            ]);
        }, 'Unable to retrieve special requests right now.', 'Special requests index failed.');
    }

    public function show(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => $this->respondWith($request, $specialOrder),
            'Unable to retrieve the special request right now.', 'Special request show failed.');
    }

    /** `{read: bool}`: opening a request reads it; «تحديد كغير مقروء» unreads it. */
    public function markRead(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['read' => ['required', 'boolean']]);

        return $this->handleRequestFailure(function () use ($request, $specialOrder, $data): JsonResponse {
            $specialOrder->forceFill(['is_read' => (bool) $data['read']])->save();

            return $this->respondWith($request, $specialOrder);
        }, 'Unable to update the special request right now.', 'Special request read update failed.');
    }

    private function respondWith(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $linked = $this->conversations->conversationsLinkedTo($request->user(), 'special_order', [$specialOrder->id]);

        return response()->json([
            'message' => 'Special request retrieved successfully.',
            'data' => ['request' => SpecialOrderPresenter::forAdmin(
                $specialOrder->load(SpecialOrderPresenter::RELATIONS),
                $linked[$specialOrder->id] ?? null,
            )],
        ]);
    }
}
