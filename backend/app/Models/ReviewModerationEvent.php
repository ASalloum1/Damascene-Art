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

    /** What the decision that led to a stored review status is called. */
    public static function actionFor(string $status): string
    {
        return match ($status) {
            'rejected' => 'hidden',
            'published' => 'published',
            default => 'returned_to_review',
        };
    }

    /** Log one decision or edit on a product review or store rating (ADR 0031). */
    public static function record(RateFeedback|RateFeedbackProduct $review, string $action, ?int $actorId, ?string $reason = null): self
    {
        return self::query()->create([
            'review_type' => $review instanceof RateFeedbackProduct ? 'product' : 'store',
            'review_id' => $review->getKey(),
            'action' => $action,
            'reason' => $reason,
            'actor_id' => $actorId,
        ]);
    }
}
