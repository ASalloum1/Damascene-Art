<?php

namespace App\Models;

use App\Support\Money;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BranchSettlement extends Model
{
    protected $fillable = [
        'online_store_id',
        'branch_store_id',
        'sent_amount',
        'sent_by_user_id',
        'idempotency_key',
        'request_fingerprint',
        'sent_at',
    ];

    protected function casts(): array
    {
        return [
            'sent_amount' => 'decimal:2',
            'sent_at' => 'datetime',
        ];
    }

    public function onlineStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'online_store_id');
    }

    public function branchStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'branch_store_id');
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by_user_id');
    }

    public function events(): HasMany
    {
        return $this->hasMany(BranchSettlementEvent::class)->orderBy('id');
    }

    /** @return array{received_cents: int, released_cents: int, outstanding_cents: int} */
    public function balances(): array
    {
        $centsOf = fn (string $type): int => $this->events
            ->where('event_type', $type)
            ->sum(fn (BranchSettlementEvent $event): int => Money::nearestCents($event->amount));
        $receivedCents = $centsOf('receipt');
        $releasedCents = $centsOf('shortfall_release');

        return [
            'received_cents' => $receivedCents,
            'released_cents' => $releasedCents,
            'outstanding_cents' => max(0, Money::nearestCents($this->sent_amount) - $receivedCents - $releasedCents),
        ];
    }

    public function reference(): string
    {
        return 'BS-'.str_pad((string) $this->getKey(), 4, '0', STR_PAD_LEFT);
    }
}
