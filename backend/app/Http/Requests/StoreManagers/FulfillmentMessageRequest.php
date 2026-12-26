<?php

namespace App\Http\Requests\StoreManagers;

use App\Http\Requests\Concerns\NeedsBranch;
use App\Http\Requests\Orders\FulfillmentMessageRequest as AnyStoreRequest;

class FulfillmentMessageRequest extends AnyStoreRequest
{
    use NeedsBranch;
}
