<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreContactUsRequest;
use App\Services\customers\ContactUsService;
use Illuminate\Http\JsonResponse;

class ContactUsController extends Controller
{
    public function __construct(
        private readonly ContactUsService $contactUsService,
    ) {
    }

    public function store(StoreContactUsRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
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
        }, 'Unable to send contact message right now.', 'Contact us store failed.');
    }
}
