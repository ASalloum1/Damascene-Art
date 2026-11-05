<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Services\Auth\ActorLoginService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class LoginController extends Controller
{
    public function __construct(
        private readonly ActorLoginService $actorLoginService,
    ) {
    }

    public function store(LoginRequest $request): JsonResponse
    {
        try {
            $payload = $this->actorLoginService->login($request->validated());

            return response()->json([
                'message' => 'Logged in successfully.',
                'data' => [
                    'token' => $payload['token'],
                    'token_type' => 'Bearer',
                    'user' => $payload['user'],
                ],
            ]);
        } catch (HttpException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], $exception->getStatusCode());
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Login failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to log in right now.',
            ], 500);
        }
    }
}
