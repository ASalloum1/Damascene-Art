<?php

namespace App\Http\Resources\Reviews;

use App\Http\Resources\ApiResource;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Support\ReviewVisibility;
use Illuminate\Http\Request;

/**
 * A review as its writer sees it, with the status that nobody else on the site sees.
 *
 * @mixin RateFeedbackProduct
 */
class OwnReviewResource extends ApiResource
{
    public function __construct(RateFeedback|RateFeedbackProduct $review)
    {
        parent::__construct($review);
    }

    public function toArray(Request $request): array
    {
        $status = ReviewVisibility::customerStatus($this->resource);

        return [
            'rating' => ReviewVisibility::rating($this->resource),
            'text' => $this->feedback,
            'status' => $status,
            'hidden_reason' => $status === 'hidden' ? $this->moderation_reason : null,
            'submitted_at' => ReviewVisibility::submittedAt($this->resource)?->toIso8601String(),
            /**
             * A reply written before the review was hidden stays with staff (ADR 0031).
             *
             * @var ReviewReplyResource|null
             */
            'reply' => $status === 'hidden' ? null : ReviewReplyResource::of($this->resource),
        ];
    }
}
