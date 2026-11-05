<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreContactUsRequest;
use App\Services\customers\ContactUsService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class ContactUsController extends Controller
{
    public function __construct(
        private readonly ContactUsService $contactUsService,
    ) {
    }

    public function store(StoreContactUsRequest $request): JsonResponse
    {
        try {
            $contactUs = $this->contactUsService->store(
                $request->user()->customer,
                $request->validated(),
            );

            return response()->json([
                'message' => 'Contact message sent successfully.',
                'data' => [
                    'contact_us' => $contactUs,
                ],
            ], 201);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Contact us store failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to send contact message right now.',
            ], 500);
        }
    }
}
