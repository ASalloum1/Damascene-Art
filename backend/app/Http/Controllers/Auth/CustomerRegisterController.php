<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerRegisterRequest;
use App\Services\Auth\CustomerRegisterService;
use Illuminate\Http\JsonResponse;

class CustomerRegisterController extends Controller
{
    /** The same for every address: who already has an account is told by email only (ADR 0055). */
    public const CHECK_EMAIL = 'Check your email to continue.';

    public function __construct(
        private readonly CustomerRegisterService $customerRegisterService,
    ) {}

    public function store(CustomerRegisterRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $this->customerRegisterService->register($request->validated(), $request->getPreferredLanguage(['ar', 'en']));

            return response()->json(['message' => self::CHECK_EMAIL], 202);
        }, 'Unable to register customer right now.', 'Customer registration failed.');
    }
}
