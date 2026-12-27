<?php

namespace App\Http\Requests\StoreManagers;

use App\Http\Requests\Concerns\NeedsBranch;
use App\Http\Requests\Orders\OrderStatusRequest as AnyStoreRequest;

class OrderStatusRequest extends AnyStoreRequest
{
    use NeedsBranch;
}
