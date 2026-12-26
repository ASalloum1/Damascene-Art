<?php

namespace App\Http\Controllers\Concerns;

use App\Http\Requests\Reviews\EmailReviewerRequest;
use App\Http\Requests\Reviews\PublicReplyRequest;
use App\Http\Requests\Reviews\ReviewStatusRequest;
use App\Services\backoffice\BackofficeService;
use App\Support\ReviewAnalysis;
use App\Support\ReviewRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Review moderation shared by the admin and the online manager (ADR 0031). The
 * using controller provides $this->backofficeService and respond().
 *
 * @property-read BackofficeService $backofficeService
 */
trait ManagesReviews
{
    public function reviews(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'reviews' => $this->backofficeService->reviews($request->query()),
            'rules' => ReviewRules::forStaff(),
            // The emotion catalogue and whether the analysis service is up (ADRs 0033 and 0052).
            'analysis' => ReviewAnalysis::catalogue(),
        ], 'Reviews retrieved successfully.', 'Unable to retrieve reviews right now.');
    }

    public function updateReviewStatus(ReviewStatusRequest $request, string $source, int $review): JsonResponse
    {
        return $this->respond(fn (): array => [
            'review' => $this->backofficeService->updateReviewStatus($source, $review, $request->validated(), actor: $request->user()),
        ], 'Review updated successfully.', 'Unable to update review right now.');
    }

    public function replyToReview(EmailReviewerRequest $request, string $source, int $review): JsonResponse
    {
        return $this->respond(fn (): array => $this->backofficeService->replyToReview($source, $review, $request->validated()), 'Review reply sent successfully.', 'Unable to send review reply right now.');
    }

    public function storeReviewPublicReply(PublicReplyRequest $request, string $source, int $review): JsonResponse
    {
        return $this->respond(fn (): array => [
            'review' => $this->backofficeService->setReviewPublicReply($source, $review, $request->validated('text'), $request->user()),
        ], 'Public reply saved successfully.', 'Unable to save the public reply right now.');
    }

    public function destroyReviewPublicReply(Request $request, string $source, int $review): JsonResponse
    {
        return $this->respond(fn (): array => [
            'review' => $this->backofficeService->setReviewPublicReply($source, $review, null, $request->user()),
        ], 'Public reply removed successfully.', 'Unable to remove the public reply right now.');
    }

    public function reviewEvents(string $source, int $review): JsonResponse
    {
        return $this->respond(fn (): array => [
            'events' => $this->backofficeService->reviewEvents($source, $review),
        ], 'Review history retrieved successfully.', 'Unable to retrieve the review history right now.');
    }
}
