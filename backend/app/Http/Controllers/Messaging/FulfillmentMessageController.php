<?php

namespace App\Http\Controllers\Messaging;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Services\messaging\FulfillmentMessageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FulfillmentMessageController extends Controller
{
    use ValidatesApiRequests;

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

    public function storeMessage(Request $request, int $allocation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $allocation): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'body' => ['required', 'string', 'max:5000'],
            ]);

            return response()->json([
                'message' => 'Fulfillment message sent successfully.',
                'data' => $this->service->sendMessage($request->user(), $allocation, (string) $data['body']),
            ], 201);
        }, 'Unable to send fulfillment message right now.', 'Messaging.FulfillmentMessageController.storeMessage', translateHttpExceptions: true);
    }
}
