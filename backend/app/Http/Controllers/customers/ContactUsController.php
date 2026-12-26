<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreContactUsRequest;
use App\Http\Resources\Messages\SentContactMessageResource;
use App\Services\customers\ContactUsService;
use Illuminate\Http\JsonResponse;

class ContactUsController extends Controller
{
    public function __construct(
        private readonly ContactUsService $contactUsService,
    ) {}

    public function store(StoreContactUsRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->contactUsService->storeWithConversation(
                $request->user()->customer,
                $request->validated(),
                $request->file('image'),
            );

            return response()->json([
                'message' => 'Contact message sent successfully.',
                'data' => [
                    'contact_us' => SentContactMessageResource::make($result['contact_us'])->resolve(),
                    'conversation' => $result['conversation'],
                    'message' => $result['message'],
                ],
            ], 201);
        }, 'Unable to send contact message right now.', 'Contact us store failed.', translateHttpExceptions: true);
    }
}
