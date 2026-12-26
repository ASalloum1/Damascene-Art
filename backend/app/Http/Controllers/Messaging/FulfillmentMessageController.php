<?php

namespace App\Http\Controllers\Messaging;

use App\Http\Controllers\Controller;
use App\Http\Requests\Messaging\SendFulfillmentMessageRequest;
use App\Services\messaging\FulfillmentMessageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FulfillmentMessageController extends Controller
{
    public function __construct(
        private readonly FulfillmentMessageService $service,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Fulfillment messages retrieved successfully.',
                'data' => $this->service->listForStaff($request->user()),
            ]);
        }, 'Unable to retrieve fulfillment messages right now.', 'Messaging.FulfillmentMessageController.index', translateHttpExceptions: true);
    }

    public function storeMessage(SendFulfillmentMessageRequest $request, int $allocation): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Fulfillment message sent successfully.',
            'data' => $this->service->sendMessage($request->user(), $allocation, (string) $request->validated('body')),
        ], 201), 'Unable to send fulfillment message right now.', 'Messaging.FulfillmentMessageController.storeMessage', translateHttpExceptions: true);
    }
}
