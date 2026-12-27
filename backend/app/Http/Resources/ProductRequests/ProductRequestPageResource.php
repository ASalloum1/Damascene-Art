<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use Illuminate\Http\Request;

/** One page of the whole list of product requests. */
class ProductRequestPageResource extends ApiResource
{
    /** @param array{page: int, per_page: int, total: int, counts: array<string, int>, rows: list<array{request_id: int|string, line_id: int|null}>} $page */
    public function __construct(private readonly array $page)
    {
        parent::__construct($page);
    }

    public function toArray(Request $request): array
    {
        return [
            'page' => $this->page['page'],
            'per_page' => $this->page['per_page'],
            // The rows on all pages, after the type and the search.
            'total' => $this->page['total'],
            /**
             * The requests of each type, before the type and the search.
             *
             * @var array{all: int, restock: int, addition: int, modification: int}
             */
            'counts' => $this->page['counts'],
            /**
             * The rows of this page in their order. A row by product name also names the line of its restock request.
             *
             * @var list<array{request_id: int|string, line_id: int|null}>
             */
            'rows' => $this->page['rows'],
        ];
    }
}
