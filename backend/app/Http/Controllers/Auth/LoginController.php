<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

class LoginController extends Controller
{
    public function store(): JsonResponse
    {
        return response()->json(['message' => 'Not found.'], 404);
    }
}
