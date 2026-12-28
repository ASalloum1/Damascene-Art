<?php

namespace App\Http\Resources\Inventory;

use App\Http\Resources\ApiResource;
use Illuminate\Http\Request;

/** Where a page of the finished transfers stands in the list. */
class FinishedTransfersPageResource extends ApiResource
{
    /** @param array{per_page: int, remaining: int, next_cursor: int|null} $page */
    public function __construct(private readonly array $page)
    {
        parent::__construct($page);
    }

    public function toArray(Request $request): array
    {
        return [
            'per_page' => $this->page['per_page'],
            // How many follow this page.
            'remaining' => $this->page['remaining'],
            /**
             * Send it as `cursor` for the next page. `null` on the last one.
             *
             * @var int|null
             */
            'next_cursor' => $this->page['next_cursor'],
        ];
    }
}
