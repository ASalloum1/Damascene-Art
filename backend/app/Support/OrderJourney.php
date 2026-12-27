<?php

namespace App\Support;

use App\Models\Cart;
use App\Models\CustomerReturnVisit;
use App\Models\OrderItemAllocation;
use App\Models\User;
use App\Services\online\OrderRefusalService;
use DateTimeInterface;

/**
 * What happened to an order, who did it and when, for the staff who open it (#404). Every fact comes from the order, its
 * pieces, its refusal and its return visits. A step that surely happened but left no date or person says so with a null:
 * the screen then shows only what is known.
 */
class OrderJourney
{
    /**
     * @return array<int, array<string, mixed>>
     *
     * @scramble-return list<array{
     *     step: string, at: string|null, by: array{id: int, name: string}|null, place?: string|null, place_kind?: string|null,
     *     quantity?: int, piece?: int, to?: string|null, amount?: float|null, shipping?: float,
     * }>
     */
    public static function of(Cart $cart): array
    {
        $cart->loadMissing([
            'shipping',
            'shippedBy',
            'cancelledBy',
            'deliveredBy',
            'refusal.destinationStore',
            'refusal.refusedBy',
            'refusal.receivedBy',
            'returnVisits.store',
            'returnVisits.confirmedBy',
            'productCarts.allocations.store',
            'productCarts.allocations.handedOffBy',
            'productCarts.allocations.receivedBy',
            'productCarts.allocations.shortageReportedBy',
            'productCarts.allocations.replacementChosenBy',
            'productCarts.allocations.replacedBy.store',
            'productCarts.allocations.events.actor',
        ]);
        $status = ApiPresenter::normalizeOrderStatus($cart->status);
        $steps = [self::step('placed', $cart->placed_at ?? $cart->created_at)];

        foreach ($cart->productCarts->flatMap->allocations->sortBy('id') as $piece) {
            array_push($steps, ...self::pieceSteps($piece));
        }

        if ($cart->shipped_at || in_array($status, ['shipped', 'completed', 'returned', 'refused'], true)) {
            $steps[] = self::step('shipped', $cart->shipped_at, $cart->shippedBy, [
                'amount' => $cart->shipping?->agreed_shipping_price === null ? null : (float) $cart->shipping->agreed_shipping_price,
            ]);
        }
        if ($cart->completed_at || in_array($status, ['completed', 'returned'], true)) {
            $steps[] = self::step('delivered', $cart->completed_at, $cart->deliveredBy);
        }
        if ($refusal = $cart->refusal) {
            $steps[] = self::step('refused', $refusal->refused_at, $refusal->refusedBy, self::place($refusal->destinationStore));
            if ($refusal->received_at) {
                $steps[] = self::step('parcel_received', $refusal->received_at, $refusal->receivedBy, self::place($refusal->destinationStore));
            }
        }
        foreach ($cart->returnVisits->whereNotNull('confirmed_at')->sortBy('confirmed_at') as $visit) {
            /** @var CustomerReturnVisit $visit */
            $steps[] = self::step('refunded', $visit->confirmed_at, $visit->confirmedBy, [
                ...self::place($visit->store),
                'amount' => $visit->actual_paid === null ? null : (float) $visit->actual_paid,
                // The staff's total of an order leaves the shipping out, so the part of it that went back is said.
                'shipping' => (float) $visit->shipping_due_amount,
            ]);
        }
        if ($cart->cancelled_at || $status === 'cancelled') {
            $steps[] = self::step('cancelled', $cart->cancelled_at, $cart->cancelledBy);
        }

        return $steps;
    }

    /** @return array<int, array<string, mixed>> */
    private static function pieceSteps(OrderItemAllocation $piece): array
    {
        $what = [...self::place($piece->store), 'quantity' => (int) $piece->quantity, 'piece' => $piece->id];
        $moved = $piece->handed_off_at !== null;
        // The online store's own pieces are counted as received from the start: nobody handed them over.
        if (! $moved && $piece->fulfillment_status === 'received' && $piece->store?->kind === 'online') {
            return [self::step('own_stock', null, null, $what)];
        }
        $steps = self::takenBack($piece, $what);
        if ($moved || in_array($piece->fulfillment_status, ['in_transit', 'received', 'cancelled_received'], true)) {
            $steps[] = self::step('handed_off', $piece->handed_off_at, $piece->handedOffBy, $what);
        }
        if ($piece->shortage_reported_at || in_array($piece->fulfillment_status, ['shortage', 'cancelled_shortage'], true)) {
            $steps[] = self::step($piece->wentMissingOnTheWay() ? 'missing' : 'shortage', $piece->shortage_reported_at, $piece->shortageReportedBy, $what);
        }
        if ($piece->replaced_at || $piece->fulfillment_status === 'replaced') {
            $steps[] = self::step('replaced', $piece->replaced_at, $piece->replacementChosenBy, [...$what, 'to' => $piece->replacedBy?->store?->name]);
        }
        if ($piece->received_at || in_array($piece->fulfillment_status, ['received', 'cancelled_received'], true)) {
            $steps[] = self::step('received', $piece->received_at, $piece->receivedBy, $what);
        }

        return $steps;
    }

    /**
     * The hand-overs that did not stand, and the pieces that were missing at their place until they were found (ADR 0064).
     * The row keeps only what holds.
     *
     * @param  array<string, mixed>  $what
     * @return array<int, array<string, mixed>>
     */
    private static function takenBack(OrderItemAllocation $piece, array $what): array
    {
        $steps = [];
        // What a step takes back, by the step.
        $undoes = ['handoff_undone' => 'handed_off', 'found' => 'shortage'];
        $last = [];
        foreach ($piece->events as $event) {
            $before = $undoes[$event->event_type] ?? null;
            if ($before === null) {
                $last[$event->event_type] = $event;

                continue;
            }
            foreach (array_filter([$last[$before] ?? null, $event]) as $step) {
                $steps[] = self::step($step->event_type, $step->created_at, $step->actor, [...$what, 'quantity' => $step->quantity]);
            }
            unset($last[$before]);
        }

        return $steps;
    }

    /** @return array{place: string|null, place_kind: string|null} */
    private static function place(mixed $store): array
    {
        return ['place' => $store?->name, 'place_kind' => $store?->kind];
    }

    /**
     * @param  array<string, mixed>  $more
     * @return array<string, mixed>
     */
    private static function step(string $step, ?DateTimeInterface $at, ?User $by = null, array $more = []): array
    {
        return ['step' => $step, 'at' => $at, 'by' => OrderRefusalService::person($by), ...$more];
    }
}
