<?php

namespace App\Http\Resources\Notifications;

use App\Http\Resources\ApiResource;
use Illuminate\Http\Request;

/** Where a page of the notifications stands in the list. */
class NotificationPageResource extends ApiResource
{
    /** @param array{per_page: int, unread_count: int, remaining: int, next_cursor: string|null} $page */
    public function __construct(private readonly array $page)
    {
        parent::__construct($page);
    }

    public function toArray(Request $request): array
    {
        return [
            'per_page' => $this->page['per_page'],
            // Every notification that waits to be read, whatever the filters are.
            'unread_count' => $this->page['unread_count'],
            // How many of the notifications that fit the filters follow this page.
            'remaining' => $this->page['remaining'],
            // Send it as `cursor` for the next page. `null` on the last one.
            'next_cursor' => $this->page['next_cursor'],
        ];
    }
}
