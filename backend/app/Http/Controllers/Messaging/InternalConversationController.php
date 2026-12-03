<?php

namespace App\Http\Controllers\Messaging;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Services\messaging\InternalConversationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class InternalConversationController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly InternalConversationService $service,
    ) {}

    public function contacts(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Internal messaging contacts retrieved successfully.',
                'data' => [
                    'contacts' => $this->service->contacts($request->user()),
                ],
            ]);
        }, 'Unable to retrieve messaging contacts right now.', 'Messaging.InternalConversationController.contacts', translateHttpExceptions: true);
    }

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Internal conversations retrieved successfully.',
                'data' => $this->service->listForUser($request->user()),
            ]);
        }, 'Unable to retrieve conversations right now.', 'Messaging.InternalConversationController.index', translateHttpExceptions: true);
    }

    public function store(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'recipient_user_id' => ['required', 'integer', 'min:1'],
            ]);
            $result = $this->service->startOrFindDirect($request->user(), (int) $data['recipient_user_id']);

            return response()->json([
                'message' => $result['created']
                    ? 'Internal conversation started successfully.'
                    : 'Internal conversation retrieved successfully.',
                'data' => [
                    'conversation' => $result['conversation'],
                ],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to start conversation right now.', 'Messaging.InternalConversationController.store', translateHttpExceptions: true);
    }

    public function show(Request $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            return response()->json([
                'message' => 'Internal conversation retrieved successfully.',
                'data' => $this->service->show($request->user(), $conversation),
            ]);
        }, 'Unable to retrieve conversation right now.', 'Messaging.InternalConversationController.show', translateHttpExceptions: true);
    }

    public function storeMessage(Request $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'body' => ['nullable', 'string', 'max:5000'],
                'image' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
            ]);

            $result = $this->service->sendMessage(
                $request->user(),
                $conversation,
                $data['body'] ?? null,
                $request->file('image'),
            );

            return response()->json([
                'message' => 'Message sent successfully.',
                'data' => $result,
            ], 201);
        }, 'Unable to send message right now.', 'Messaging.InternalConversationController.storeMessage', translateHttpExceptions: true);
    }

    public function markRead(Request $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'last_read_message_id' => ['nullable', 'integer', 'min:1'],
            ]);

            $result = $this->service->markRead(
                $request->user(),
                $conversation,
                isset($data['last_read_message_id']) ? (int) $data['last_read_message_id'] : null,
            );

            return response()->json([
                'message' => 'Conversation marked as read successfully.',
                'data' => $result,
            ]);
        }, 'Unable to update read status right now.', 'Messaging.InternalConversationController.markRead', translateHttpExceptions: true);
    }

    public function attachment(Request $request, int $conversation, int $attachment): Response
    {
        try {
            $record = $this->service->resolveAttachment($request->user(), $conversation, $attachment);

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
            Log::error('Messaging.InternalConversationController.attachment', [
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
