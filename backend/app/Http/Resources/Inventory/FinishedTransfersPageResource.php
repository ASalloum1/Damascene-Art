<?php

namespace App\Http\Resources\Inventory;

use App\Http\Resources\ApiResource;
use Illuminate\Http\Request;

/** Where a page of the finished transfers stands in the list. */
class FinishedTransfersPageResource extends ApiResource
{
    /** @param array{per_page: int, total: int, next_cursor: int|null} $page */
    public function __construct(private readonly array $page)
    {
        parent::__construct($page);
    }

    public function toArray(Request $request): array
    {
        return [
            'per_page' => $this->page['per_page'],
            // The finished transfers that fit the search, on all pages.
            'total' => $this->page['total'],
            /**
             * Send it as `cursor` for the next page. `null` on the last one.
             *
             * @var int|null
             */
            'next_cursor' => $this->page['next_cursor'],
        ];
    }
}
