<?php

namespace App\Http\Controllers\Messaging;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Services\messaging\SupportConversationService;
use App\Support\SupportConversationRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class CustomerSupportConversationController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly SupportConversationService $service,
    ) {}

    public function linkables(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Linkable customer records retrieved successfully.',
                'data' => $this->service->linkableRecordsForCustomer($request->user()),
            ]);
        }, 'Unable to retrieve your records right now.', 'Messaging.CustomerSupportConversationController.linkables', translateHttpExceptions: true);
    }

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Support conversations retrieved successfully.',
                'data' => $this->service->listForCustomer($request->user()),
            ]);
        }, 'Unable to retrieve support conversations right now.', 'Messaging.CustomerSupportConversationController.index', translateHttpExceptions: true);
    }

    public function store(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'subject' => ['required', 'string', 'max:'.SupportConversationRules::SUBJECT_MAX],
                'body' => ['nullable', 'string', 'max:'.SupportConversationRules::BODY_MAX],
                'image' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
                'linked_type' => ['nullable', 'string', 'in:order,return_request,special_order'],
                'linked_id' => ['nullable', 'integer', 'min:1'],
            ]);

            $result = $this->service->createFromCustomer(
                $request->user(),
                $data,
                $request->file('image'),
            );

            return response()->json([
                'message' => 'Support conversation started successfully.',
                'data' => $result,
            ], 201);
        }, 'Unable to start support conversation right now.', 'Messaging.CustomerSupportConversationController.store', translateHttpExceptions: true);
    }

    public function show(Request $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            return response()->json([
                'message' => 'Support conversation retrieved successfully.',
                'data' => $this->service->showForCustomer($request->user(), $conversation),
            ]);
        }, 'Unable to retrieve support conversation right now.', 'Messaging.CustomerSupportConversationController.show', translateHttpExceptions: true);
    }

    public function storeMessage(Request $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'body' => ['nullable', 'string', 'max:'.SupportConversationRules::BODY_MAX],
                'image' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
            ]);

            $result = $this->service->sendMessageByCustomer(
                $request->user(),
                $conversation,
                $data['body'] ?? null,
                $request->file('image'),
            );

            return response()->json([
                'message' => 'Message sent successfully.',
                'data' => $result,
            ], 201);
        }, 'Unable to send support message right now.', 'Messaging.CustomerSupportConversationController.storeMessage', translateHttpExceptions: true);
    }

    public function markRead(Request $request, int $conversation): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $conversation): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'last_read_message_id' => ['nullable', 'integer', 'min:1'],
            ]);

            $result = $this->service->markReadForCustomer(
                $request->user(),
                $conversation,
                isset($data['last_read_message_id']) ? (int) $data['last_read_message_id'] : null,
            );

            return response()->json([
                'message' => 'Support conversation marked as read successfully.',
                'data' => $result,
            ]);
        }, 'Unable to update read status right now.', 'Messaging.CustomerSupportConversationController.markRead', translateHttpExceptions: true);
    }

    public function attachment(Request $request, int $conversation, int $attachment): Response
    {
        try {
            $record = $this->service->resolveAttachmentForCustomer($request->user(), $conversation, $attachment);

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
            Log::error('Messaging.CustomerSupportConversationController.attachment', [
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
