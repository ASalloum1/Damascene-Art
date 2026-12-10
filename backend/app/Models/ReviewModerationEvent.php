<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReviewModerationEvent extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = [
        'review_type',
        'review_id',
        'action',
        'reason',
        'actor_id',
    ];

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
}
