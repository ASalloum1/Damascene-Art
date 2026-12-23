<?php

namespace App\Services\messaging;

use App\Events\InternalMessageSent;
use App\Models\Conversation;
use App\Models\ConversationMessage;
use App\Models\ConversationMessageAttachment;
use App\Models\ConversationParticipant;
use App\Models\SystemNotification;
use App\Models\User;
use App\Notifications\InternalMessageReceivedNotification;
use App\Support\ApiPresenter;
use App\Support\StaffNotificationKind;
use App\Support\StaffText;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class InternalConversationService
{
    private const STAFF_TYPES = ['admin', 'store-manager', 'online-manager'];

    /**
     * @return array<int, array<string, mixed>>
     */
    public function contacts(User $actor): array
    {
        return User::query()
            ->with(['admin', 'storeManager.store'])
            ->whereIn('type', self::STAFF_TYPES)
            ->where('id', '!=', $actor->id)
            ->orderBy('first_name')
            ->orderBy('last_name')
            ->orderBy('id')
            ->get()
            ->filter(fn (User $user): bool => $this->isActiveStaffMember($user))
            ->map(fn (User $user): array => $this->presentUser($user))
            ->values()
            ->all();
    }

    /**
     * @return array{conversations: array<int, array<string, mixed>>, total_unread_count: int}
     */
    public function listForUser(User $actor): array
    {
        $conversations = Conversation::query()
            ->where('kind', 'direct_staff')
            ->whereHas('participants', fn ($query) => $query->where('user_id', $actor->id))
            ->with([
                'participants.user.storeManager.store',
                'latestMessage.attachments',
                'latestMessage.sender',
            ])
            ->orderByDesc('last_message_at')
            ->orderByDesc('id')
            ->get();

        $totalUnread = 0;
        $presented = $conversations->map(function (Conversation $conversation) use ($actor, &$totalUnread): array {
            $item = $this->presentConversation($conversation, $actor);
            $totalUnread += $item['unread_count'];

            return $item;
        })->values()->all();

        return [
            'conversations' => $presented,
            'total_unread_count' => $totalUnread,
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>, created: bool}
     */
    public function startOrFindDirect(User $actor, int $recipientUserId): array
    {
        if ($recipientUserId === (int) $actor->id) {
            throw new HttpException(422, 'You cannot start a conversation with yourself.');
        }

        $recipient = User::query()
            ->with(['admin', 'storeManager.store'])
            ->find($recipientUserId);

        if (! $recipient || ! $this->isActiveStaffMember($recipient)) {
            throw new HttpException(422, 'Selected recipient is not an active staff manager.');
        }

        $directKey = $this->directKey($actor->id, $recipient->id);

        $existing = Conversation::query()
            ->where('kind', 'direct_staff')
            ->where('direct_key', $directKey)
            ->with(['participants.user.storeManager.store', 'latestMessage.attachments', 'latestMessage.sender'])
            ->first();

        if ($existing) {
            return [
                'conversation' => $this->presentConversation($existing, $actor),
                'created' => false,
            ];
        }

        try {
            $conversation = DB::transaction(function () use ($actor, $recipient, $directKey): Conversation {
                $conversation = Conversation::query()->create([
                    'kind' => 'direct_staff',
                    'direct_key' => $directKey,
                    'status' => 'open',
                    'created_by_user_id' => $actor->id,
                    'last_message_at' => null,
                ]);

                ConversationParticipant::query()->create([
                    'conversation_id' => $conversation->id,
                    'user_id' => $actor->id,
                    'role_snapshot' => (string) $actor->type,
                ]);

                ConversationParticipant::query()->create([
                    'conversation_id' => $conversation->id,
                    'user_id' => $recipient->id,
                    'role_snapshot' => (string) $recipient->type,
                ]);

                return $conversation;
            });

            $conversation->load(['participants.user.storeManager.store', 'latestMessage.attachments', 'latestMessage.sender']);

            return [
                'conversation' => $this->presentConversation($conversation, $actor),
                'created' => true,
            ];
        } catch (QueryException $exception) {
            $existingAfterRace = Conversation::query()
                ->where('kind', 'direct_staff')
                ->where('direct_key', $directKey)
                ->with(['participants.user.storeManager.store', 'latestMessage.attachments', 'latestMessage.sender'])
                ->first();

            if ($existingAfterRace) {
                return [
                    'conversation' => $this->presentConversation($existingAfterRace, $actor),
                    'created' => false,
                ];
            }

            throw $exception;
        }
    }

    /**
     * @return array{conversation: array<string, mixed>, messages: array<int, array<string, mixed>>}
     */
    public function show(User $actor, int $conversationId): array
    {
        $conversation = $this->findAuthorizedConversation($actor, $conversationId);
        $conversation->load([
            'participants.user.storeManager.store',
            'latestMessage.attachments',
            'latestMessage.sender',
            'messages.sender.storeManager.store',
            'messages.attachments',
        ]);

        return [
            'conversation' => $this->presentConversation($conversation, $actor),
            'messages' => $conversation->messages
                ->map(fn (ConversationMessage $message): array => $this->presentMessage($message, $conversation->id))
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>, message: array<string, mixed>}
     */
    public function sendMessage(User $actor, int $conversationId, ?string $rawBody, ?UploadedFile $image): array
    {
        $conversation = $this->findAuthorizedConversation($actor, $conversationId);
        $body = is_string($rawBody) ? trim($rawBody) : null;
        if ($body === '') {
            $body = null;
        }

        if ($body === null && $image === null) {
            throw new HttpException(422, 'A message must contain text or an image.');
        }

        $storedPath = null;
        if ($image !== null) {
            $extension = strtolower($image->guessExtension() ?: $image->getClientOriginalExtension() ?: 'png');
            $storedPath = $image->storeAs(
                'private/internal-conversations/'.$conversation->id,
                Str::uuid()->toString().'.'.$extension,
                'local',
            );
            if (! is_string($storedPath) || $storedPath === '') {
                throw new HttpException(500, 'Unable to store message attachment.');
            }
        }

        try {
            $result = DB::transaction(function () use ($actor, $conversation, $body, $image, $storedPath): array {
                // Serialize per-conversation sends so message IDs and read cursors stay ordered.
                $lockedConversation = Conversation::query()
                    ->whereKey($conversation->id)
                    ->lockForUpdate()
                    ->firstOrFail();

                $message = ConversationMessage::query()->create([
                    'conversation_id' => $lockedConversation->id,
                    'sender_user_id' => $actor->id,
                    'body' => $body,
                ]);

                if ($image !== null && $storedPath !== null) {
                    ConversationMessageAttachment::query()->create([
                        'message_id' => $message->id,
                        'disk' => 'local',
                        'path' => $storedPath,
                        'original_name' => Str::limit($image->getClientOriginalName() ?: 'image', 255, ''),
                        'mime_type' => (string) ($image->getMimeType() ?: $image->getClientMimeType() ?: 'application/octet-stream'),
                        'size_bytes' => (int) ($image->getSize() ?: 0),
                    ]);
                }

                $lockedConversation->forceFill([
                    'last_message_at' => $message->created_at ?? now(),
                ])->save();

                ConversationParticipant::query()
                    ->where('conversation_id', $lockedConversation->id)
                    ->where('user_id', $actor->id)
                    ->update(['last_read_message_id' => $message->id]);

                $recipientParticipant = ConversationParticipant::query()
                    ->with('user')
                    ->where('conversation_id', $lockedConversation->id)
                    ->where('user_id', '!=', $actor->id)
                    ->first();

                $notification = null;
                if ($recipientParticipant?->user) {
                    $recipient = $recipientParticipant->user;
                    $senderName = ApiPresenter::fullName($actor->first_name, $actor->last_name) ?: $actor->email;
                    $preview = $body !== null ? Str::limit($body, 140) : null;

                    $notification = SystemNotification::record(StaffNotificationKind::InternalMessage, [
                        'sender' => $senderName,
                        'preview' => $preview,
                    ], [
                        'audience' => $recipient->type,
                        'store_id' => null,
                        'user_id' => $recipient->id,
                        'type' => 'message',
                        'title' => 'رسالة داخلية من '.StaffText::name($senderName),
                        'description' => $preview ?? 'أرسل صورة مرفقة في محادثة داخلية.',
                        'link' => $this->conversationNotificationLink($recipient, $lockedConversation->id),
                    ]);
                }

                return [
                    'conversation' => $lockedConversation,
                    'message' => $message,
                    'recipient' => $recipientParticipant?->user,
                    'notification' => $notification,
                ];
            });
        } catch (Throwable $exception) {
            if ($storedPath !== null) {
                Storage::disk('local')->delete($storedPath);
            }
            throw $exception;
        }

        /** @var Conversation $savedConversation */
        $savedConversation = $result['conversation'];
        /** @var ConversationMessage $savedMessage */
        $savedMessage = $result['message'];
        /** @var User|null $recipient */
        $recipient = $result['recipient'];
        /** @var SystemNotification|null $notification */
        $notification = $result['notification'];

        $savedMessage->load(['sender.storeManager.store', 'attachments']);
        $savedConversation->load(['participants.user.storeManager.store', 'latestMessage.attachments', 'latestMessage.sender']);

        $presentedMessage = $this->presentMessage($savedMessage, $savedConversation->id);
        $presentedConversation = $this->presentConversation($savedConversation, $actor);

        // Broadcast after commit; never fail an already-committed message on broadcast outage.
        try {
            broadcast(new InternalMessageSent($savedConversation->id, $presentedMessage));
        } catch (Throwable $exception) {
            Log::error('InternalConversationService.sendMessage: failed to broadcast message event', [
                'conversation_id' => $savedConversation->id,
                'message_id' => $savedMessage->id,
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);
        }

        if ($recipient && $notification) {
            try {
                $recipient->notify(new InternalMessageReceivedNotification([
                    'notification_id' => $notification->id,
                    'conversation_id' => $savedConversation->id,
                    'message_id' => $savedMessage->id,
                    'sender_id' => $actor->id,
                    'sender_name' => ApiPresenter::fullName($actor->first_name, $actor->last_name) ?: $actor->email,
                    'title' => $notification->title,
                    'description' => $notification->description,
                    'link' => $notification->link,
                    'created_at' => $savedMessage->created_at?->toISOString(),
                ]));
            } catch (Throwable $exception) {
                Log::error('InternalConversationService.sendMessage: failed to broadcast recipient notification', [
                    'conversation_id' => $savedConversation->id,
                    'message_id' => $savedMessage->id,
                    'recipient_user_id' => $recipient->id,
                    'exception_class' => $exception::class,
                    'file' => $exception->getFile(),
                    'line' => $exception->getLine(),
                ]);
            }
        }

        return [
            'conversation' => $presentedConversation,
            'message' => $presentedMessage,
        ];
    }

    /**
     * @return array{conversation_id: int, last_read_message_id: int|null, unread_count: int, total_unread_count: int}
     */
    public function markRead(User $actor, int $conversationId, ?int $requestedLastMessageId = null): array
    {
        $conversation = $this->findAuthorizedConversation($actor, $conversationId);

        /** @var ConversationParticipant $participant */
        $participant = ConversationParticipant::query()
            ->where('conversation_id', $conversation->id)
            ->where('user_id', $actor->id)
            ->firstOrFail();

        if ($requestedLastMessageId !== null) {
            $exists = ConversationMessage::query()
                ->where('conversation_id', $conversation->id)
                ->whereKey($requestedLastMessageId)
                ->exists();

            if (! $exists) {
                throw new HttpException(422, 'The specified message does not belong to this conversation.');
            }
            $targetMessageId = $requestedLastMessageId;
        } else {
            $targetMessageId = ConversationMessage::query()
                ->where('conversation_id', $conversation->id)
                ->max('id');
            $targetMessageId = $targetMessageId !== null ? (int) $targetMessageId : null;
        }

        $currentReadId = $participant->last_read_message_id !== null ? (int) $participant->last_read_message_id : 0;
        if ($targetMessageId !== null && $targetMessageId > $currentReadId) {
            $participant->forceFill(['last_read_message_id' => $targetMessageId])->save();
        }

        $link = $this->conversationNotificationLink($actor, $conversation->id);
        SystemNotification::query()
            ->where('user_id', $actor->id)
            ->where('type', 'message')
            ->where('link', $link)
            ->where('is_read', false)
            ->update(['is_read' => true]);

        $unreadCount = $this->unreadCountForParticipant($conversation->id, $actor->id, $participant->last_read_message_id);
        $list = $this->listForUser($actor);

        return [
            'conversation_id' => $conversation->id,
            'last_read_message_id' => $participant->last_read_message_id,
            'unread_count' => $unreadCount,
            'total_unread_count' => $list['total_unread_count'],
        ];
    }

    public function resolveAttachment(User $actor, int $conversationId, int $attachmentId): ConversationMessageAttachment
    {
        $conversation = $this->findAuthorizedConversation($actor, $conversationId);

        $attachment = ConversationMessageAttachment::query()
            ->whereKey($attachmentId)
            ->whereHas('message', fn ($query) => $query->where('conversation_id', $conversation->id))
            ->first();

        if (! $attachment) {
            throw new HttpException(404, 'Attachment not found.');
        }

        if (! Storage::disk($attachment->disk)->exists($attachment->path)) {
            throw new HttpException(404, 'Attachment file is unavailable.');
        }

        return $attachment;
    }

    private function findAuthorizedConversation(User $actor, int $conversationId): Conversation
    {
        $conversation = Conversation::query()
            ->where('kind', 'direct_staff')
            ->find($conversationId);

        if (! $conversation) {
            throw new HttpException(403, 'You do not have access to this conversation.');
        }

        $isParticipant = ConversationParticipant::query()
            ->where('conversation_id', $conversation->id)
            ->where('user_id', $actor->id)
            ->exists();

        if (! $isParticipant) {
            throw new HttpException(403, 'You do not have access to this conversation.');
        }

        return $conversation;
    }

    private function isActiveStaffMember(User $user): bool
    {
        if (! in_array($user->type, self::STAFF_TYPES, true)) {
            return false;
        }

        $status = strtolower(trim((string) ($user->status ?? 'active')));
        if (! in_array($status, ['active', 'نشط', 'مفعل'], true)) {
            return false;
        }

        if ($user->type === 'admin') {
            return $user->admin !== null;
        }

        $manager = $user->storeManager;
        if (! $manager) {
            return false;
        }

        $managerStatus = strtolower(trim((string) ($manager->status ?? 'active')));
        if (! in_array($managerStatus, ['active', 'نشط', 'مفعل'], true)) {
            return false;
        }

        if ($user->type === 'online-manager') {
            return $manager->store?->system_key === 'online-store';
        }

        return true;
    }

    private function directKey(int $userA, int $userB): string
    {
        $min = min($userA, $userB);
        $max = max($userA, $userB);

        return $min.':'.$max;
    }

    private function conversationNotificationLink(User $recipient, int $conversationId): string
    {
        $prefix = $recipient->type === 'admin' ? '/admin/' : '/store/';

        return $prefix.'?page=messages&tab=internal&conversation='.$conversationId;
    }

    private function unreadCountForParticipant(int $conversationId, int $userId, ?int $lastReadMessageId): int
    {
        return ConversationMessage::query()
            ->where('conversation_id', $conversationId)
            ->where('sender_user_id', '!=', $userId)
            ->when($lastReadMessageId !== null, fn ($query) => $query->where('id', '>', $lastReadMessageId))
            ->count();
    }

    /**
     * @return array<string, mixed>
     */
    private function presentConversation(Conversation $conversation, User $actor): array
    {
        $selfParticipant = $conversation->participants->firstWhere('user_id', $actor->id);
        $peerParticipant = $conversation->participants->first(fn (ConversationParticipant $p): bool => (int) $p->user_id !== (int) $actor->id);
        $latestMessage = $conversation->latestMessage;

        return [
            'id' => $conversation->id,
            'kind' => $conversation->kind,
            'status' => $conversation->status,
            'last_message_at' => $conversation->last_message_at?->toISOString(),
            'unread_count' => $selfParticipant
                ? $this->unreadCountForParticipant($conversation->id, $actor->id, $selfParticipant->last_read_message_id)
                : 0,
            'last_read_message_id' => $selfParticipant?->last_read_message_id,
            'peer' => $peerParticipant?->user ? $this->presentUser($peerParticipant->user) : null,
            'last_message' => $latestMessage ? $this->presentMessage($latestMessage, $conversation->id) : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentMessage(ConversationMessage $message, int $conversationId): array
    {
        return [
            'id' => $message->id,
            'conversation_id' => $conversationId,
            'sender_user_id' => $message->sender_user_id,
            'sender' => $message->sender ? $this->presentUser($message->sender) : null,
            'body' => $message->body,
            'attachments' => $message->attachments
                ->map(fn (ConversationMessageAttachment $attachment): array => [
                    'id' => $attachment->id,
                    'original_name' => $attachment->original_name,
                    'mime_type' => $attachment->mime_type,
                    'size_bytes' => $attachment->size_bytes,
                    'url' => '/api/staff/internal-conversations/'.$conversationId.'/attachments/'.$attachment->id,
                ])
                ->values()
                ->all(),
            'created_at' => $message->created_at?->toISOString(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentUser(User $user): array
    {
        return [
            'id' => $user->id,
            'full_name' => ApiPresenter::fullName($user->first_name, $user->last_name) ?: $user->email,
            'email' => $user->email,
            'role' => $user->type,
            'store_name' => $user->storeManager?->store?->name,
        ];
    }
}
