<?php

namespace App\Models;

use App\Support\RestorationStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

/** One photo of a broken mosaic box that a customer sent to see it whole again (#414, ADR 0060). */
class Restoration extends Model
{
    protected $fillable = [
        'customer_id',
        'status',
        'reason',
        'corners',
        'folder',
        'width',
        'height',
        'proposal',
        'damage_share',
        'engine_job_id',
        'resumes',
        'queued_at',
        'started_at',
        'unreachable_since',
        'finished_at',
    ];

    protected $casts = [
        'status' => RestorationStatus::class,
        'corners' => 'array',
        'width' => 'integer',
        'height' => 'integer',
        'damage_share' => 'float',
        'resumes' => 'integer',
        'queued_at' => 'datetime',
        'started_at' => 'datetime',
        'unreachable_since' => 'datetime',
        'finished_at' => 'datetime',
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    /** What the customer sent the store from it (#415); one at most. Never by its number (migration 000415). */
    public function request(): HasOne
    {
        return $this->hasOne(SpecialOrder::class, 'request_key', 'folder');
    }
}
