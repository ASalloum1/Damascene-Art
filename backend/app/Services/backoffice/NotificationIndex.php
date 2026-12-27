<?php

namespace App\Services\backoffice;

use App\Http\Resources\Notifications\StaffNotificationResource;
use App\Models\SystemNotification;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;

/**
 * One page of a staff member's notifications. The next page goes on after the last row, not after a number of rows, so
 * what is read or arrives in between neither hides a row nor brings one twice.
 */
class NotificationIndex
{
    /** The types with a name of their own in the page's filter; `other` is the rest. */
    public const CATEGORIES = ['order', 'alert', 'message', 'financial', 'user'];

    public const OTHER = 'other';

    private const PER_PAGE = 25;

    /**
     * @param  Builder<SystemNotification>  $visible  every notification that the reader may see
     * @param  array{per_page?: int|string, cursor?: string, read?: bool|int|string, category?: string}  $filters
     * @return array{notifications: list<array<string, mixed>>, page: array{per_page: int, unread_count: int, total: int, next_cursor: string|null}}
     */
    public function page(Builder $visible, array $filters): array
    {
        $rows = (clone $visible)
            ->when(isset($filters['read']), fn (Builder $query) => $query->where('is_read', (bool) $filters['read']))
            ->when($filters['category'] ?? null, fn (Builder $query, string $category) => $category === self::OTHER
                ? $query->whereNotIn('type', self::CATEGORIES)
                : $query->where('type', $category));
        $perPage = (int) ($filters['per_page'] ?? self::PER_PAGE);
        $found = (clone $rows)
            ->when($filters['cursor'] ?? null, fn (Builder $query, string $cursor) => $this->after($query, $cursor))
            ->latest()->latest('id')
            ->limit($perPage + 1)
            ->get();
        $listed = $found->take($perPage);

        return [
            'notifications' => $listed->map(fn (SystemNotification $row): array => StaffNotificationResource::make($row)->resolve())->values()->all(),
            'page' => [
                'per_page' => $perPage,
                'unread_count' => (clone $visible)->where('is_read', false)->count(),
                'total' => $rows->count(),
                'next_cursor' => $found->count() > $perPage ? $listed->last()->created_at->getTimestamp().'_'.$listed->last()->id : null,
            ],
        ];
    }

    /** @param Builder<SystemNotification> $query */
    private function after(Builder $query, string $cursor): void
    {
        [$timestamp, $id] = explode('_', $cursor);
        $at = Carbon::createFromTimestamp((int) $timestamp, config('app.timezone'));

        $query->where(fn (Builder $rest) => $rest->where('created_at', '<', $at)
            ->orWhere(fn (Builder $same) => $same->where('created_at', $at)->where('id', '<', (int) $id)));
    }
}
