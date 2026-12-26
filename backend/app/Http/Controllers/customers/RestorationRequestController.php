<?php

namespace App\Http\Controllers\customers;

use App\Exceptions\RestorationRefused;
use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\SpecialOrder;
use App\Services\restorations\RestorationRequestService;
use App\Support\SpecialOrderPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** A customer asks the store to restore a box (#415, ADR 0061). */
class RestorationRequestController extends Controller
{
    public function __construct(private readonly RestorationRequestService $requests) {}

    /** 201 for a new request, 200 with the same one when it was sent before. */
    public function store(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $sent = $this->send($request->user()->customer, $request);

            return response()->json([
                'message' => 'Restoration request sent.',
                'data' => ['special_order' => SpecialOrderPresenter::forCustomer($sent)],
            ], $sent->wasRecentlyCreated ? 201 : 200);
        }, 'Unable to send this request right now.', 'RestorationRequestController.store');
    }

    /** Either `restoration_id`, or `photo` with a `request_key` and the damage painted (`mask`) or in words; never both. */
    private function send(Customer $customer, Request $request): SpecialOrder
    {
        $note = $this->note($request->input('note'));
        // Also when it is no file: a painting that did not arrive as one is refused, never left out in silence.
        $mask = $request->file('mask') ?? $request->input('mask');
        if ($request->input('restoration_id') === null) {
            $requestKey = $request->input('request_key');

            return $this->requests->sendPhoto(
                $customer,
                Str::isUuid($requestKey) ? $requestKey : throw $this->invalid(),
                $request->file('photo'),
                $mask === null && $note === null ? throw new RestorationRefused('note_required', 422) : $note,
                $mask,
            );
        }
        $restorationId = filter_var($request->input('restoration_id'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($restorationId === false || $request->files->has('photo') || $mask !== null) {
            throw $this->invalid();
        }

        return $this->requests->sendRestoration($customer, $restorationId, $note);
    }

    /** Trimmed, and null when it is empty: by the middleware of every request. */
    private function note(mixed $note): ?string
    {
        if ($note !== null && ! is_string($note)) {
            throw $this->invalid();
        }
        if (mb_strlen((string) $note) > RestorationRequestService::NOTE_MAX) {
            throw new RestorationRefused('note_too_long', 422, ['max' => RestorationRequestService::NOTE_MAX]);
        }

        return $note;
    }

    private function invalid(): RestorationRefused
    {
        return new RestorationRefused('request_invalid', 422);
    }
}
