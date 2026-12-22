<?php

namespace App\Models;

use App\Models\Concerns\HasEmotionAnalysis;
use App\Support\ReviewVisibility;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RateFeedback extends Model
{
    use HasEmotionAnalysis;
    use HasFactory;

    protected $table = 'rate_feedbacks';

    protected $fillable = [
        'customer_id',
        'feedback',
        'rate',
        'status',
        'cart_id',
        'submitted_at',
        'moderation_reason',
        'moderated_at',
        'moderated_by',
        'public_reply',
        'public_reply_at',
        'public_reply_by',
    ];

    protected function casts(): array
    {
        return [
            'submitted_at' => 'datetime',
            'moderated_at' => 'datetime',
            'public_reply_at' => 'datetime',
        ];
    }

    public function scopeVisible(Builder $query): Builder
    {
        return ReviewVisibility::scopeVisible($query);
    }

    public function scopeNewestFirst(Builder $query): Builder
    {
        return ReviewVisibility::scopeNewestFirst($query);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function moderator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'moderated_by');
    }

    public function publicReplier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'public_reply_by');
    }

    public function cart(): BelongsTo
    {
        return $this->belongsTo(Cart::class);
    }
}
