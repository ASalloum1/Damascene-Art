<?php

namespace App\Http\Requests\StoreManagers;

use App\Http\Requests\ApiFormRequest;
use App\Http\Requests\Concerns\NeedsBranch;

abstract class BranchRequest extends ApiFormRequest
{
    use NeedsBranch;
}
