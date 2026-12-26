<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Models\SpecialOrder;
use App\Services\admins\SpecialRequestLogService;
use App\Services\admins\SpecialRequestQuoteService;
use App\Services\admins\SpecialRequestStageService;
use App\Services\messaging\SupportConversationService;
use App\Services\restorations\RestorationRequestPictures;
use App\Support\SpecialOrderPresenter;
use App\Support\SpecialRequestLogPeriod;
use App\Support\SupportConversationRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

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

    /** A USD amount: the agreed price or the collected amount. Fits decimal(12,2). */
    private const MONEY = ['numeric', 'gt:0', 'decimal:0,2', 'max:9999999999.99'];

    public function __construct(
        private readonly SpecialRequestStageService $stages,
        private readonly SupportConversationService $conversations,
        private readonly SpecialRequestLogService $log,
        private readonly SpecialRequestQuoteService $quotes,
        private readonly RestorationRequestPictures $pictures,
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

    /**
     * `?period=`: a month (`2026-12`) or a week starting Saturday (`w2026-12-05`), in the
     * site's time zone; the current month when absent. A malformed key, a week key that is
     * not a Saturday, or a period after the current one is 422.
     */
    public function log(Request $request): JsonResponse
    {
        $data = $request->validate(['period' => ['nullable', 'string', 'max:20']]);
        $period = isset($data['period']) ? SpecialRequestLogPeriod::fromKey($data['period']) : SpecialRequestLogPeriod::current();
        if ($period === null || $period->isAfterCurrent()) {
            throw ValidationException::withMessages(['period' => 'Choose a week or month up to the current one.']);
        }

        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Special requests log retrieved successfully.',
            'data' => $this->log->forPeriod($period, $request->user()),
        ]), 'Unable to retrieve the special requests log right now.', 'Special requests log failed.');
    }

    /** A picture of a restoration request (#415), through this session; there is no public address. */
    public function picture(SpecialOrder $specialOrder, string $kind): Response
    {
        return $this->pictures->response($specialOrder, $kind);
    }

    public function show(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => $this->respondWith($request, $specialOrder),
            'Unable to retrieve the special request right now.', 'Special request show failed.');
    }

    /**
     * `{read: bool}`: opening a request reads it; «تحديد كغير مقروء» unreads it.
     * Opening a new request also moves it to «قيد المعالجة» (SpecialRequestStageService::open).
     */
    public function markRead(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['read' => ['required', 'boolean']]);

        return $this->handleRequestFailure(function () use ($request, $specialOrder, $data): JsonResponse {
            if (! $data['read']) {
                $specialOrder->forceFill(['is_read' => false])->save();

                return $this->respondWith($request, $specialOrder);
            }

            return $this->respondWith($request, $this->stages->open($specialOrder));
        }, 'Unable to update the special request right now.', 'Special request read update failed.');
    }

    /**
     * `{price, message?}`: «أرسل السعر للعميل». Posts the message (or one the server writes
     * with the price) in the request's conversation and awaits the customer (round 4).
     */
    public function quote(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate([
            'price' => ['required', ...self::MONEY],
            'message' => ['nullable', 'string', 'max:'.SupportConversationRules::BODY_MAX],
        ]);

        return $this->transition($request, fn (): SpecialOrder => $this->quotes->send($specialOrder, (float) $data['price'], $data['message'] ?? null, $request->user()), 'Special request quote failed.');
    }

    /** `{price}`: the price agreed with the customer, in USD, above zero. */
    public function accept(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['price' => ['required', ...self::MONEY]]);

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
     * `{status, amount?}`: the next execution step, «تم الشحن» or «تم التسليم».
     * «تم التسليم» needs `amount`, the USD actually collected (#263); «تم الشحن» drops it.
     */
    public function advance(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', 'string', Rule::in(['shipped', 'completed'])],
            'amount' => ['exclude_unless:status,completed', 'required', ...self::MONEY],
        ]);
        $amount = isset($data['amount']) ? (float) $data['amount'] : null;

        return $this->transition($request, fn (): SpecialOrder => $this->stages->advance($specialOrder, $data['status'], $request->user(), $amount), 'Special request execution step failed.');
    }

    /** `{reason?}`: stops an accepted request before delivery. */
    public function cancel(Request $request, SpecialOrder $specialOrder): JsonResponse
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:'.self::NOTE_MAX]]);

        return $this->transition($request, fn (): SpecialOrder => $this->stages->cancel($specialOrder, $data['reason'] ?? null, $request->user()), 'Special request cancel failed.');
    }

    /**
     * Every move answers with the request as the board reads it. A refused stage move
     * answers its own 409 (SpecialOrderTransitionRefused); the quote's conversation errors
     * (a conversation closed meanwhile, no active customer) keep their 409/422.
     */
    private function transition(Request $request, callable $move, string $operation): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => $this->respondWith($request, $move()),
            'Unable to update the special request right now.', $operation, translateHttpExceptions: true);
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
