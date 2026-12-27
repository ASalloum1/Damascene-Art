<?php

namespace App\Http\Resources\Reviews;

use App\Http\Resources\ApiResource;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\ReviewModerationEvent;
use App\Support\ApiPresenter;
use App\Support\ReviewAnalysis;
use App\Support\ReviewVisibility;
use Illuminate\Http\Request;

/**
 * A review of a product or of the store, as staff read it.
 *
 * @mixin RateFeedbackProduct
 */
class ReviewResource extends ApiResource
{
    /** @param array{edited: array<int, string>, conversations: array<int, array{id: int, status: string, last_message_at: string|null}>} $links */
    public function __construct(RateFeedback|RateFeedbackProduct $review, private readonly array $links)
    {
        parent::__construct($review);
    }

    public function toArray(Request $request): array
    {
        $ofProduct = $this->resource instanceof RateFeedbackProduct;
        // The status customers see, the 72-hour deadline and the last staff decision (ADR 0031).
        $status = ReviewVisibility::effectiveStatus($this->resource);
        $storedStatus = ApiPresenter::normalizeReviewStatus($this->status);

        // A review without a customer account or a product sends null: the
        // staff screens name it in their own language.
        return [
            'id' => $this->id,
            'source' => $ofProduct ? 'product' : 'customer',
            'customer' => ApiPresenter::fullName($this->customer?->user?->first_name, $this->customer?->user?->last_name) ?: null,
            'email' => $this->customer?->user?->email,
            'product' => $ofProduct ? $this->product?->name : null,
            'rating' => (int) ($this->rate ?? 0),
            'text' => $this->feedback,
            'date' => $this->created_at,
            'status' => $status,
            'status_label' => ApiPresenter::reviewStatusLabel($status),
            'submitted_at' => ReviewVisibility::submittedAt($this->resource)?->toIso8601String(),
            'auto_published' => ReviewVisibility::autoPublished($this->resource),
            'decision_due_at' => ReviewVisibility::decisionDueAt($this->resource)?->toIso8601String(),
            'auto_publish_at' => ReviewVisibility::autoPublishAt($this->resource)?->toIso8601String(),
            'overdue' => ReviewVisibility::overdue($this->resource),
            'moderation' => $this->moderated_at ? [
                'action' => ReviewModerationEvent::actionFor($storedStatus),
                'reason' => $this->moderation_reason,
                'by' => $this->moderator ? ApiPresenter::fullName($this->moderator->first_name, $this->moderator->last_name) : null,
                'at' => $this->moderated_at->toIso8601String(),
            ] : null,
            'public_reply' => filled($this->public_reply) ? [
                'text' => $this->public_reply,
                'by' => $this->publicReplier ? ApiPresenter::fullName($this->publicReplier->first_name, $this->publicReplier->last_name) : null,
                'at' => $this->public_reply_at?->toIso8601String(),
            ] : null,
            'customer_user_id' => $this->customer?->user_id,
            'edited_at' => $this->links['edited'][$this->getKey()] ?? null,
            /** @var array{id: int, status: string, last_message_at: string|null}|null */
            'support_conversation' => $this->links['conversations'][$this->getKey()] ?? null,
            // Emotion analysis is the Admin's and the online manager's only (ADR 0033); store-scoped lists drop it.
            'analysis' => ReviewAnalysis::present($this->resource),
        ];
    }
}
