<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Models\SpecialOrder;
use App\Services\admins\SpecialRequestStageService;
use App\Services\messaging\SupportConversationService;
use App\Support\SpecialOrderPresenter;
use App\Support\SpecialOrderStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * The admin's board of custom orders and wholesale requests (spec #245, #258).
 * Admin only: routes/Admin.php sits behind `actor:admin`, so the online and
 * branch managers get 403. #260 adds the stage changes and the decision
 * (SpecialRequestStageService); a refused move answers 409 with a `code`.
 * Each request carries its site conversation with the customer (#262).
 */
class SpecialRequestController extends Controller
{
    /** The longest rejection reason, closing note or cancellation reason (the board's textarea limit). */
    private const NOTE_MAX = 300;

    public function __construct(
        private readonly SpecialRequestStageService $stages,
        private readonly SupportConversationService $conversations,
    ) {}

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

    /** `{status}`: one of the follow-up stages before the decision. */
    public function setStatus(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['status' => ['required', 'string', Rule::in(SpecialOrderStatus::OPEN)]]);

        return $this->transition($request, fn (): SpecialOrder => $this->stages->setFollowUpStage($specialOrder, $data['status']), 'Special request status update failed.');
    }

    /** `{price}`: the price agreed with the customer, in USD, above zero. */
    public function accept(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['price' => ['required', 'numeric', 'gt:0', 'decimal:0,2', 'max:9999999999.99']]);

        return $this->transition($request, fn (): SpecialOrder => $this->stages->accept($specialOrder, (float) $data['price'], $request->user()), 'Special request accept failed.');
    }

    /** `{reason?}`: the store declined the order. */
    public function reject(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:'.self::NOTE_MAX]]);

        return $this->transition($request, fn (): SpecialOrder => $this->stages->reject($specialOrder, $data['reason'] ?? null, $request->user()), 'Special request reject failed.');
    }

    /** `{note?}`: the inquiry ended, or the customer chose not to go on. */
    public function close(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:'.self::NOTE_MAX]]);

        return $this->transition($request, fn (): SpecialOrder => $this->stages->close($specialOrder, $data['note'] ?? null, $request->user()), 'Special request close failed.');
    }

    /**
     * `{status}`: the next execution step, «تم الشحن» or «تم التسليم».
     * SEAM(#263): the collected amount joins this body for `completed`; validate it here
     * and pass it as the service's `$details`.
     */
    public function advance(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['status' => ['required', 'string', Rule::in(['shipped', 'completed'])]]);

        return $this->transition($request, fn (): SpecialOrder => $this->stages->advance($specialOrder, $data['status'], $request->user()), 'Special request execution step failed.');
    }

    /** `{reason?}`: stops an accepted request before delivery. */
    public function cancel(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:'.self::NOTE_MAX]]);

        return $this->transition($request, fn (): SpecialOrder => $this->stages->cancel($specialOrder, $data['reason'] ?? null, $request->user()), 'Special request cancel failed.');
    }

    /** Every move answers with the request as the board reads it. */
    private function transition(Request $request, callable $move, string $operation): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => $this->respondWith($request, $move()),
            'Unable to update the special request right now.', $operation);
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
