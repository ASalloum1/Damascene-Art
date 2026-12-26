<?php

namespace Tests\Fixtures;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/** A controller as the API reference refuses it: each action checks a field without a form request. */
class ChecksItsOwnRequest
{
    public function onTheRequest(Request $request): void
    {
        $request->validate(['name' => ['required']]);
    }

    public function withAValidator(Request $request): void
    {
        Validator::make($request->all(), ['name' => ['required']])->validate();
    }

    public function inAnotherMethod(Request $request): void
    {
        $this->onTheRequest($request);
    }
}
