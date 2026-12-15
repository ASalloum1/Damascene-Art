<?php

namespace App\Services\admins;

use App\Models\SpecialOrder;
use App\Models\User;
use App\Services\messaging\SupportConversationService;
use App\Support\BusinessDay;
use App\Support\SpecialOrderPresenter;
use App\Support\SpecialOrderStatus;
use App\Support\SpecialRequestLogPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * The admin's log of custom orders and wholesale requests (spec #245, #263): for one week
 * or month, the requests decided (accepted, rejected, closed) or cancelled after acceptance,
 * and the money collected, with the period's totals and a summary of every period up to
 * now for the side rail.
 *
 * Money counts by the date it was collected; accepted, rejected and closed by the decision
 * date; cancelled by the cancellation date (owner, 11 and 12 Dec 2026). A cancelled request
 * was accepted first, so its decision counts as accepted in the decision's period. A row
 * without a decision date fits no period: the owner dropped any handling for such rows
 * (all current requests are test data).
 * Reads `special_orders` alone; no treasury link until #256.
 */
class SpecialRequestLogService
{
    public function __construct(private readonly SupportConversationService $conversations) {}

    /**
     * Each row's request carries its site conversation (#262), as on the board, so a row can
     * open it («الرسائل»). `$admin` is who reads the log: the unread counts are theirs.
     *
     * @return array<string, mixed>
     */
    public function forPeriod(SpecialRequestLogPeriod $period, User $admin): array
    {
        $events = $this->events(SpecialOrder::query()
            ->where(fn ($query) => $query->whereNotNull('decided_at')->orWhereNotNull('collected_at')->orWhereNotNull('cancelled_at'))
            ->get(['id', 'status', 'agreed_price', 'decided_at', 'collected_amount', 'collected_at', 'cancelled_at']));

        $inPeriod = $events->filter(fn (array $event): bool => $period->contains($event['at']))
            ->sortBy([['at', 'desc'], ['order', 'desc'], ['id', 'desc']])
            ->values();
        $orders = SpecialOrder::query()
            ->with(SpecialOrderPresenter::RELATIONS)
            ->findMany($inPeriod->pluck('id')->unique()->all())
            ->keyBy('id');
        $linked = $this->conversations->conversationsLinkedTo($admin, 'special_order', $orders->keys()->all());

        return [
            'timezone' => BusinessDay::timezone(),
            'period' => [
                ...$period->toArray(),
                'switch_key' => $period->switchKey(),
                'previous' => $period->shift(-1)->key(),
                'next' => $period->isCurrent() ? null : $period->shift(1)->key(),
            ],
            'totals' => $this->totals($inPeriod),
            'pending' => $this->pending(),
            'rows' => $inPeriod->map(fn (array $event): array => [
                'event' => $event['event'],
                'business_date' => BusinessDay::containing($event['at'])->date(),
                'at' => CarbonImmutable::instance($event['at'])->toISOString(),
                'amount' => $event['amount'],
                'request' => SpecialOrderPresenter::forAdmin($orders[$event['id']], $linked[$event['id']] ?? null),
            ])->all(),
            'periods' => $this->periods($events, $period->unit),
        ];
    }

    /**
     * Which rows a period lists (owner, 12 Dec 2026): a request shows in every period where
     * something happened to it: once for its decision (`decided`, in the period of
     * `decided_at`) and once for its collected money (`collected`, in the period of
     * `collected_at`). A request accepted in November and collected in December appears in
     * both months, and a period's collected total equals the sum of its `collected` rows'
     * amounts. An acceptance row carries the agreed price as its amount (owner, 13 Dec 2026).
     * A request cancelled after acceptance also leaves the board for the log (owner, 12 Dec
     * 2026): `cancelled`, in the period of `cancelled_at`, with no money (nothing is collected
     * before delivery). Its acceptance still counts as accepted in the decision's period.
     * The rule lives here only.
     *
     * @param  Collection<int, SpecialOrder>  $orders
     * @return Collection<int, array{id: int, event: string, order: int, kind: string, at: \DateTimeInterface, amount: int|float|null, price: float}>
     */
    private function events(Collection $orders): Collection
    {
        return $orders->flatMap(function (SpecialOrder $order): array {
            $events = [];
            if ($order->decided_at !== null) {
                $status = SpecialOrderStatus::normalize($order->status);
                $kind = in_array($status, ['rejected', 'closed'], true) ? $status : 'accepted';
                $events[] = [
                    'id' => $order->id,
                    'event' => 'decided',
                    'order' => 0,
                    'kind' => $kind,
                    'at' => $order->decided_at,
                    // An acceptance shows its agreed price; a rejection or closing has none.
                    'amount' => $kind === 'accepted' ? self::money((float) $order->agreed_price) : null,
                    'price' => (float) $order->agreed_price,
                ];
            }
            if ($order->cancelled_at !== null) {
                $events[] = [
                    'id' => $order->id,
                    'event' => 'cancelled',
                    'order' => 2,
                    'kind' => 'cancelled',
                    'at' => $order->cancelled_at,
                    'amount' => null,
                    'price' => (float) $order->agreed_price,
                ];
            }
            if ($order->collected_at !== null) {
                $events[] = [
                    'id' => $order->id,
                    'event' => 'collected',
                    'order' => 1,
                    'kind' => 'collected',
                    'at' => $order->collected_at,
                    'amount' => self::money((float) $order->collected_amount),
                    'price' => (float) $order->agreed_price,
                ];
            }

            return $events;
        })->values();
    }

    /**
     * Money still to collect, as of now and in no period (owner, round 5, 13 Dec 2026): the
     * agreed prices of every accepted request not yet delivered and not cancelled, whenever it
     * was accepted. It moves to a period's collected total on delivery.
     *
     * @return array{amount: int|float, count: int}
     */
    private function pending(): array
    {
        $open = SpecialOrder::query()
            ->whereNotNull('decided_at')
            ->get(['id', 'status', 'agreed_price'])
            ->filter(fn (SpecialOrder $order): bool => SpecialOrderStatus::nextExecutionStep($order->status) !== null);

        return ['amount' => self::money($open->sum(fn (SpecialOrder $order): float => (float) $order->agreed_price)), 'count' => $open->count()];
    }

    /**
     * A period's figures. `collected` and `collected_count` are the sum and number of its
     * `collected` rows.
     *
     * @param  Collection<int, array<string, mixed>>  $events
     * @return array{collected: int|float, collected_count: int, accepted: int, rejected: int, closed: int, cancelled: int, agreed: int|float}
     */
    private function totals(Collection $events): array
    {
        $decided = $events->where('event', 'decided');
        $accepted = $decided->where('kind', 'accepted');
        $collected = $events->where('event', 'collected');

        return [
            'collected' => self::money($collected->sum('amount')),
            'collected_count' => $collected->count(),
            'accepted' => $accepted->count(),
            'rejected' => $decided->where('kind', 'rejected')->count(),
            'closed' => $decided->where('kind', 'closed')->count(),
            'cancelled' => $events->where('event', 'cancelled')->count(),
            'agreed' => self::money($accepted->sum('price')),
        ];
    }

    /**
     * Every period of this unit from the earliest event's to the current one, newest first,
     * each with its totals: the log's side rail.
     *
     * @param  Collection<int, array<string, mixed>>  $events
     * @return array<int, array<string, mixed>>
     */
    private function periods(Collection $events, string $unit): array
    {
        $byKey = $events->groupBy(fn (array $event): string => SpecialRequestLogPeriod::containing($event['at'], $unit)->key());
        $current = SpecialRequestLogPeriod::current($unit);
        $earliest = $events->min('at');
        $first = $earliest ? SpecialRequestLogPeriod::containing($earliest, $unit) : $current;

        $list = [];
        for ($period = $current; $period->start->gte($first->start); $period = $period->shift(-1)) {
            $inPeriod = $byKey->get($period->key(), collect());
            $list[] = [...$period->toArray(), 'rows' => $inPeriod->count(), ...$this->totals($inPeriod)];
        }

        return $list;
    }

    /** Cents rounded; a whole amount as an integer, as the presenter's amounts. */
    private static function money(float|int $value): int|float
    {
        $value = round((float) $value, 2);

        return floor($value) === $value ? (int) $value : $value;
    }
}
