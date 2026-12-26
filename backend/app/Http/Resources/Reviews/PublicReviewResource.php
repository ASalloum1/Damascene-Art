<?php

namespace App\Http\Resources\Reviews;

use App\Http\Resources\ApiResource;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Support\ReviewVisibility;
use Illuminate\Http\Request;

/**
 * A visible review, as every visitor reads it.
 *
 * @mixin RateFeedbackProduct
 */
class PublicReviewResource extends ApiResource
{
    public function __construct(RateFeedback|RateFeedbackProduct $review)
    {
        parent::__construct($review);
    }

    public function toArray(Request $request): array
    {
        return [
            'author' => $this->author(),
            'rating' => ReviewVisibility::rating($this->resource),
            'text' => $this->feedback,
            'submitted_at' => ReviewVisibility::submittedAt($this->resource)?->toIso8601String(),
        ];
    }

    /** The first name with the first letter of the last one. */
    private function author(): ?string
    {
        $user = $this->customer?->user;
        $first = trim((string) $user?->first_name);

        if ($first === '') {
            return null;
        }

        $last = trim((string) $user->last_name);

        return $last === '' ? $first : $first.' '.mb_substr($last, 0, 1).'.';
    }
}
