<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\BranchSettlement;
use App\Models\BranchSettlementEvent;
use App\Support\ApiPresenter;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;

/** @mixin BranchSettlement */
class ReportedSettlementResource extends ApiResource
{
    public function __construct(
        BranchSettlement $settlement,
        private readonly CarbonImmutable $asOf,
    ) {
        parent::__construct($settlement);
    }

    public function toArray(Request $request): array
    {
        $events = $this->events->filter(fn (BranchSettlementEvent $event): bool => $event->created_at <= $this->asOf);
        $received = $events->where('event_type', 'receipt')->sum(fn (BranchSettlementEvent $event): int => Money::cents($event->amount));
        $released = $events->where('event_type', 'shortfall_release')->sum(fn (BranchSettlementEvent $event): int => Money::cents($event->amount));
        $outstanding = max(0, Money::cents($this->sent_amount) - $received - $released);

        return [
            'id' => $this->id,
            'reference' => $this->reference(),
            'branch' => ApiPresenter::storeRef($this->branchStore),
            'online_store' => ApiPresenter::storeRef($this->onlineStore),
            'sent_amount' => Money::text(Money::cents($this->sent_amount)),
            'received_amount' => Money::text($received),
            'released_amount' => Money::text($released),
            'outstanding_amount' => Money::text($outstanding),
            'status' => $outstanding === 0 ? ($released > 0 ? 'resolved' : 'received') : ($events->contains('event_type', 'receipt') ? 'under_review' : 'in_transit'),
            'sent_at' => $this->sent_at?->toIso8601String(),
            'events' => $events->map(fn (BranchSettlementEvent $event): array => [
                'id' => $event->id,
                'type' => $event->event_type,
                'amount' => Money::text(Money::cents($event->amount)),
                'recorded_by' => ApiPresenter::fullName($event->recordedBy?->first_name, $event->recordedBy?->last_name),
                'actual_recipient' => ApiPresenter::fullName($event->actualRecipient?->first_name, $event->actualRecipient?->last_name),
                'received_at_store' => ApiPresenter::storeRef($event->receivedAtStore),
                'reason' => $event->reason,
                'at' => $event->created_at?->toIso8601String(),
            ])->all(),
        ];
    }
}
