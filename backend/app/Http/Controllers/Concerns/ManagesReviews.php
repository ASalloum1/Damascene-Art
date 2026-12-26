<?php

namespace App\Http\Controllers\Concerns;

use App\Services\backoffice\BackofficeService;
use App\Support\ApiPresenter;
use App\Support\ReviewAnalysis;
use App\Support\ReviewRules;
use App\Support\ReviewVisibility;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Review moderation shared by the admin and the online manager (ADR 0031). The
 * using controller provides $this->backofficeService, respond() and
 * validateApiRequest().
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

    public function updateReviewStatus(Request $request, string $source, int $review): JsonResponse
    {
        return $this->respond(function () use ($request, $source, $review): array {
            $data = $this->validateApiRequest($request, [
                // Any stored spelling of the three statuses; anything else would skip the reason below.
                'status' => ['required', 'string', 'max:255', /** `published`, `pending` or `rejected`. */ function (string $attribute, mixed $value, Closure $fail): void {
                    if (! in_array(ApiPresenter::normalizeReviewStatus((string) $value), ['published', 'pending', 'rejected'], true)) {
                        $fail('The status must be published, pending or rejected.');
                    }
                }],
                /** Required when `status` is `rejected`: hiding always names one of the listed reasons (ADR 0031, rule 2). */
                'reason' => [
                    Rule::requiredIf(fn (): bool => ApiPresenter::normalizeReviewStatus((string) $request->input('status')) === 'rejected'),
                    'nullable',
                    'string',
                    Rule::in(ReviewVisibility::HIDE_REASONS),
                ],
            ]);

            return [
                'review' => $this->backofficeService->updateReviewStatus($source, $review, $data, actor: $request->user()),
            ];
        }, 'Review updated successfully.', 'Unable to update review right now.');
    }

    public function replyToReview(Request $request, string $source, int $review): JsonResponse
    {
        return $this->respond(function () use ($request, $source, $review): array {
            $data = $this->validateApiRequest($request, [
                'subject' => ['required', 'string', 'max:255'],
                'message' => ['required', 'string', 'min:'.ReviewRules::EMAIL_REPLY_MIN, 'max:10000'],
            ]);

            return $this->backofficeService->replyToReview($source, $review, $data);
        }, 'Review reply sent successfully.', 'Unable to send review reply right now.');
    }

    public function storeReviewPublicReply(Request $request, string $source, int $review): JsonResponse
    {
        return $this->respond(function () use ($request, $source, $review): array {
            $data = $this->validateApiRequest($request, [
                'text' => ['required', 'string', 'max:'.ReviewRules::PUBLIC_REPLY_MAX],
            ]);

            return [
                'review' => $this->backofficeService->setReviewPublicReply($source, $review, $data['text'], $request->user()),
            ];
        }, 'Public reply saved successfully.', 'Unable to save the public reply right now.');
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
