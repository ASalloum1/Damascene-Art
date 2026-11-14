<?php

namespace App\Exceptions;

use RuntimeException;

class StockUnavailableException extends RuntimeException
{
    /**
     * @param  list<array{product_id: int|null, name: string, requested_quantity: int, available_quantity: int}>  $items
     */
    public function __construct(public readonly array $items)
    {
        parent::__construct('One or more products no longer have enough available stock.');
    }
}
