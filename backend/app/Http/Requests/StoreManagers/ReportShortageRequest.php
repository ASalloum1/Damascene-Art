<?php

namespace App\Http\Requests\StoreManagers;

use App\Http\Requests\Concerns\NeedsBranch;
use App\Http\Requests\Orders\ReportShortageRequest as AnyStoreRequest;

class ReportShortageRequest extends AnyStoreRequest
{
    use NeedsBranch;
}
