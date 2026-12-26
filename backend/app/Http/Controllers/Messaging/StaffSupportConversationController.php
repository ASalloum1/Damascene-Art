<?php

namespace App\Http\Controllers\Messaging;

use App\Http\Controllers\Controller;
use App\Http\Requests\Messaging\MarkReadRequest;
use App\Http\Requests\Messaging\SupportMessageRequest;
use App\Http\Requests\Staff\ClaimConversationRequest;
use App\Http\Requests\Staff\ConversationStatusRequest;
use App\Http\Requests\Staff\StartSupportConversationRequest;
use App\Services\messaging\SupportConversationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class StaffSupportConversationController extends Controller
{
    public function __construct(
        private readonly SupportConversationService $service,
    ) {}

    public function customers(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Customers retrieved successfully.',
                'data' => [
                    'customers' => $this->service->customersForStaff($request->user()),
                ],
            ]);
        }, 'Unable to retrieve customers right now.', 'Messaging.StaffSupportConversationController.customers', translateHttpExceptions: true);
    }

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Support conversations retrieved successfully.',
                'data' => $this->service->listForStaff($request->user()),
            ]);
        }, 'Unable to retrieve support conversations right now.', 'Messaging.StaffSupportConversationController.index', translateHttpExceptions: true);
    }

    public function store(StartSupportConversationRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->service->startByStaff(
                $request->user(),
                $request->validated(),
                $request->file('image'),
            );

            return response()->json([
                'message' => 'Support conversation started successfully.',
                'data' => $result,
            ], 201);
        }, 'Unable to start support conversation right now.', 'Messaging.StaffSupportConversationController.store', translateHttpExceptions: true);
    }

    public function show(Request $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            return response()->json([
                'message' => 'Support conversation retrieved successfully.',
                'data' => $this->service->showForStaff($request->user(), $conversation),
            ]);
        }, 'Unable to retrieve support conversation right now.', 'Messaging.StaffSupportConversationController.show', translateHttpExceptions: true);
    }

    public function storeMessage(SupportMessageRequest $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            $result = $this->service->sendMessageByStaff(
                $request->user(),
                $conversation,
                $request->validated('body'),
                $request->file('image'),
            );

            return response()->json([
                'message' => 'Support reply sent successfully.',
                'data' => $result,
            ], 201);
        }, 'Unable to send support reply right now.', 'Messaging.StaffSupportConversationController.storeMessage', translateHttpExceptions: true);
    }

    public function claim(ClaimConversationRequest $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            $result = $this->service->claim(
                $request->user(),
                $conversation,
                (bool) ($request->validated('takeover') ?? false),
            );

            return response()->json([
                'message' => 'Support conversation claimed successfully.',
                'data' => $result,
            ]);
        }, 'Unable to claim support conversation right now.', 'Messaging.StaffSupportConversationController.claim', translateHttpExceptions: true);
    }

    public function release(Request $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            return response()->json([
                'message' => 'Support conversation released successfully.',
                'data' => $this->service->release($request->user(), $conversation),
            ]);
        }, 'Unable to release support conversation right now.', 'Messaging.StaffSupportConversationController.release', translateHttpExceptions: true);
    }

    public function updateStatus(ConversationStatusRequest $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Support conversation status updated successfully.',
            'data' => $this->service->updateStatus($request->user(), $conversation, (string) $request->validated('status')),
        ]), 'Unable to update support conversation status right now.', 'Messaging.StaffSupportConversationController.updateStatus', translateHttpExceptions: true);
    }

    public function markRead(MarkReadRequest $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            $data = $request->validated();

            return response()->json([
                'message' => 'Support conversation marked as read successfully.',
                'data' => $this->service->markReadForStaff(
                    $request->user(),
                    $conversation,
                    isset($data['last_read_message_id']) ? (int) $data['last_read_message_id'] : null,
                ),
            ]);
        }, 'Unable to update read status right now.', 'Messaging.StaffSupportConversationController.markRead', translateHttpExceptions: true);
    }

    public function attachment(Request $request, int $conversation, int $attachment): Response
    {
        try {
            $record = $this->service->resolveAttachmentForStaff($request->user(), $conversation, $attachment);

            return Storage::disk($record->disk)->response($record->path, $record->original_name, [
                'Content-Type' => $record->mime_type,
                'Cache-Control' => 'private, no-store',
                'X-Content-Type-Options' => 'nosniff',
            ]);
        } catch (HttpException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], $exception->getStatusCode());
        } catch (Throwable $exception) {
            Log::error('Messaging.StaffSupportConversationController.attachment', [
                'conversation_id' => $conversation,
                'attachment_id' => $attachment,
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve attachment right now.',
            ], 500);
        }
    }
}
