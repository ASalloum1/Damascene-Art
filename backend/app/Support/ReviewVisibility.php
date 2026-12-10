<?php

namespace App\Support;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * The one place that decides whether a product or store review is public (ADR 0031).
 *
 * Staff decide within 72 hours. A review nobody hid is published 7 days after it was
 * submitted; a hidden one never is.
 */
final class ReviewVisibility
{
    public const DECISION_HOURS = 72;

    public const AUTO_PUBLISH_DAYS = 7;

    /** The only reasons staff may hide a review for, whatever its stars. */
    public const HIDE_REASONS = ['abuse', 'personal_data', 'off_topic', 'spam', 'fake'];

    private const PUBLISHED = ['published', 'approved', 'منشور'];

    private const REJECTED = ['rejected', 'مرفوض'];

    public static function scopeVisible(Builder $query): Builder
    {
        $cutoff = now()->subDays(self::AUTO_PUBLISH_DAYS);

        return $query->where(function (Builder $visible) use ($cutoff): void {
            $visible
                ->whereRaw('LOWER(TRIM(status)) IN ('.self::placeholders(self::PUBLISHED).')', self::PUBLISHED)
                ->orWhere(function (Builder $waited) use ($cutoff): void {
                    $waited
                        ->where(fn (Builder $notHidden) => $notHidden
                            ->whereNull('status')
                            ->orWhereRaw('LOWER(TRIM(status)) NOT IN ('.self::placeholders(self::REJECTED).')', self::REJECTED))
                        ->whereRaw('COALESCE(submitted_at, created_at) <= ?', [$cutoff]);
                });
        });
    }

    /**
     * @return 'published'|'pending'|'rejected'
     */
    public static function effectiveStatus(Model $review): string
    {
        $stored = ApiPresenter::normalizeReviewStatus($review->status);

        if ($stored === 'pending' && self::submittedAt($review)?->lte(now()->subDays(self::AUTO_PUBLISH_DAYS))) {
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

    public static function decisionDueAt(Model $review): ?CarbonInterface
    {
        return self::submittedAt($review)?->copy()->addHours(self::DECISION_HOURS);
    }

    public static function overdue(Model $review): bool
    {
        $due = self::decisionDueAt($review);

        return self::effectiveStatus($review) === 'pending' && $due !== null && $due->isPast();
    }

    public static function submittedAt(Model $review): ?CarbonInterface
    {
        return $review->submitted_at ?? $review->created_at;
    }

    /**
     * @param  list<string>  $values
     */
    private static function placeholders(array $values): string
    {
        return implode(', ', array_fill(0, count($values), '?'));
    }
}
