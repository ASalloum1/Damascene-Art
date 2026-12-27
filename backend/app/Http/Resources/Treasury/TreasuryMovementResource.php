<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\TreasuryMovement;
use App\Models\TreasuryMovementReversal;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin TreasuryMovement */
class TreasuryMovementResource extends ApiResource
{
    /**
     * `$papers`: what this movement takes back, what took it back, and why the expense that it gives back was voided.
     *
     * @param  array{reversal: TreasuryMovementReversal|null, reversed_by: string|null, void_reason: string|null}  $papers
     */
    public function __construct(TreasuryMovement $movement, private readonly array $papers)
    {
        parent::__construct($movement);
    }

    public function toArray(Request $request): array
    {
        $signedCents = Money::cents($this->signed_amount);
        ['reversal' => $reversal, 'reversed_by' => $reversedBy, 'void_reason' => $voidReason] = $this->papers;

        return [
            'id' => $this->id,
            'type' => $this->movement_type,
            'source_type' => $this->source_type,
            'source_id' => $this->source_id,
            /** @var string|null */
            'reference' => $reversal?->reference,
            /** @var string|null */
            'original_reference' => $reversal?->original_reference,
            /** @var string|null */
            'reversed_by' => $reversedBy,
            /** @var string|null */
            'reason' => $voidReason ?? $reversal?->reason,
            'signed_amount' => Money::text($signedCents),
            'direction' => $signedCents >= 0 ? 'incoming' : 'outgoing',
            'amount' => Money::text(abs($signedCents)),
            'posted_at' => $this->posted_at?->toIso8601String(),
            'recorded_by' => ApiPresenter::fullName($this->recordedBy?->first_name, $this->recordedBy?->last_name),
        ];
    }
}
