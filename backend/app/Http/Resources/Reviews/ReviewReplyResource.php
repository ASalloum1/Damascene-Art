<?php

namespace App\Http\Resources\Reviews;

use App\Http\Resources\ApiResource;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use Illuminate\Http\Request;

/**
 * The store's answer to a review.
 *
 * @mixin RateFeedbackProduct
 */
class ReviewReplyResource extends ApiResource
{
    /** @return array<string, mixed>|null */
    public static function of(RateFeedback|RateFeedbackProduct $review): ?array
    {
        return blank($review->public_reply) ? null : self::make($review)->resolve();
    }

    public function toArray(Request $request): array
    {
        return [
            /** @var string */
            'text' => $this->public_reply,
            'replied_at' => $this->public_reply_at?->toIso8601String(),
        ];
    }
}
