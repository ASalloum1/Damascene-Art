<?php

namespace App\Support;

use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use InvalidArgumentException;

/**
 * The one place that decides whether a product or store review is public (ADR 0031).
 *
 * Staff decide within 72 hours. A review nobody hid is published 7 days after it was
 * submitted; a hidden one never is, nor one that no received order stands behind.
 */
final class ReviewVisibility
{
    public const DECISION_HOURS = 72;

    public const AUTO_PUBLISH_DAYS = 7;

    /** The only reasons staff may hide a review for, whatever its stars. */
    public const HIDE_REASONS = ['abuse', 'personal_data', 'off_topic', 'spam', 'fake'];

    /**
     * Public reviews: attributable, and published by staff or unhidden for 7 days.
     */
    public static function scopeVisible(Builder $query): Builder
    {
        $cutoff = now()->subDays(self::AUTO_PUBLISH_DAYS);
        $published = ApiPresenter::reviewStatusAliases('published');
        $rejected = ApiPresenter::reviewStatusAliases('rejected');

        return $query
            ->whereNotNull(self::attributionColumn($query->getModel()))
            ->where(function (Builder $visible) use ($cutoff, $published, $rejected): void {
                $visible
                    ->whereRaw('LOWER(TRIM(status)) IN ('.self::placeholders($published).')', $published)
                    ->orWhere(function (Builder $waited) use ($cutoff, $rejected): void {
                        $waited
                            ->where(fn (Builder $notHidden) => $notHidden
                                ->whereNull('status')
                                ->orWhereRaw('LOWER(TRIM(status)) NOT IN ('.self::placeholders($rejected).')', $rejected))
                            ->whereRaw('COALESCE(submitted_at, created_at) <= ?', [$cutoff]);
                    });
            });
    }

    /** Newest submission first, the order every review list uses. */
    public static function scopeNewestFirst(Builder $query): Builder
    {
        return $query->orderByRaw('COALESCE(submitted_at, created_at) DESC')->orderByDesc($query->getModel()->getKeyName());
    }

    /**
     * The status staff see. A review nobody can attribute to a received order never
     * publishes itself, though staff may still publish it.
     *
     * @return 'published'|'pending'|'rejected'
     */
    public static function effectiveStatus(Model $review): string
    {
        $stored = ApiPresenter::normalizeReviewStatus($review->status);

        if ($stored === 'pending'
            && self::attributable($review)
            && self::submittedAt($review)?->lte(now()->subDays(self::AUTO_PUBLISH_DAYS))) {
            return 'published';
        }

        return $stored;
    }

    /**
     * The status a customer sees on their own review.
     *
     * @return 'published'|'pending'|'hidden'
     */
    public static function customerStatus(Model $review): string
    {
        $status = self::effectiveStatus($review);

        return $status === 'rejected' ? 'hidden' : $status;
    }

    public static function autoPublished(Model $review): bool
    {
        return ApiPresenter::normalizeReviewStatus($review->status) === 'pending'
            && self::effectiveStatus($review) === 'published';
    }

    /**
     * When a review nobody decided on publishes itself; null for one that never will:
     * a decided review, or one no received order stands behind.
     *
     * @scramble-return \Illuminate\Support\Carbon|null
     */
    public static function autoPublishAt(Model $review): ?CarbonInterface
    {
        if (ApiPresenter::normalizeReviewStatus($review->status) !== 'pending' || ! self::attributable($review)) {
            return null;
        }

        return self::submittedAt($review)?->copy()->addDays(self::AUTO_PUBLISH_DAYS);
    }

    /** @scramble-return \Illuminate\Support\Carbon|null */
    public static function decisionDueAt(Model $review): ?CarbonInterface
    {
        return self::submittedAt($review)?->copy()->addHours(self::DECISION_HOURS);
    }

    public static function overdue(Model $review): bool
    {
        $due = self::decisionDueAt($review);

        return self::effectiveStatus($review) === 'pending' && $due !== null && $due->isPast();
    }

    /** From 1 to 5, also for an older row outside them. */
    public static function rating(Model $review): int
    {
        return max(1, min(5, (int) $review->rate));
    }

    public static function submittedAt(Model $review): ?CarbonInterface
    {
        return $review->submitted_at ?? $review->created_at;
    }

    private static function attributable(Model $review): bool
    {
        return $review->getAttribute(self::attributionColumn($review)) !== null;
    }

    /**
     * What ties a review to a received order: the customer for a product review
     * (eligibility is checked when it is sent), the rated order for a store rating.
     */
    private static function attributionColumn(Model $review): string
    {
        return match (true) {
            $review instanceof RateFeedbackProduct => 'customer_id',
            $review instanceof RateFeedback => 'cart_id',
            default => throw new InvalidArgumentException('Not a review model: '.$review::class),
        };
    }

    /**
     * @param  list<string>  $values
     */
    private static function placeholders(array $values): string
    {
        return implode(', ', array_fill(0, count($values), '?'));
    }
}
