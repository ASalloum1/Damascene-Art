<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Services\Auth\ActorLoginService;
use Illuminate\Http\JsonResponse;

class LoginController extends Controller
{
    public function __construct(
        private readonly ActorLoginService $actorLoginService,
    ) {
    }

    public function store(LoginRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $payload = $this->actorLoginService->login($request->validated());

            return response()->json([
                'message' => 'Logged in successfully.',
                'data' => [
                    'token' => $payload['token'],
                    'token_type' => 'Bearer',
                    'user' => $payload['user'],
                ],
            ]);
        }, 'Unable to log in right now.', 'Login failed.', translateHttpExceptions: true);
    }
}
