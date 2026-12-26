<?php

namespace App\Http\Requests\StoreManagers;

use App\Http\Requests\Concerns\NeedsBranch;
use App\Http\Requests\Orders\SendOrderFulfillmentMessageRequest as AnyStoreRequest;

class SendOrderFulfillmentMessageRequest extends AnyStoreRequest
{
    use NeedsBranch;
}
