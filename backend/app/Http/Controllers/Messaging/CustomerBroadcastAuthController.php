<?php

namespace App\Http\Controllers\Messaging;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Broadcast;

class CustomerBroadcastAuthController extends Controller
{
    /** @scramble-return array{auth: string} */
    public function authenticate(Request $request): mixed
    {
        return Broadcast::auth($request);
    }
}
