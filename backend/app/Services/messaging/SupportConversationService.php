<?php

namespace App\Services\messaging;

use App\Events\CustomerSupportInboxUpdated;
use App\Events\SupportConversationUpdated;
use App\Events\SupportMessageSent;
use App\Models\Cart;
use App\Models\ContactUs;
use App\Models\Conversation;
use App\Models\ConversationMessage;
use App\Models\ConversationMessageAttachment;
use App\Models\ConversationParticipant;
use App\Models\Customer;
use App\Models\CustomerReturnRequest;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\SpecialOrder;
use App\Models\SystemNotification;
use App\Models\User;
use App\Notifications\SupportMessageReceivedNotification;
use App\Support\ApiPresenter;
use App\Support\SpecialOrderStatus;
use App\Support\SpecialRequestFollowUp;
use App\Support\StaffNotificationKind;
use App\Support\StaffText;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class SupportConversationService
{
    public const KIND = 'customer_support';

    public const SUPPORT_TEAM_AR = 'فريق الدعم';

    public const SUPPORT_TEAM_EN = 'Support Team';

    private const SUPPORT_STAFF_TYPES = ['admin', 'online-manager'];

    private const REPEATED_REQUEST_MINUTES = 5;

    // A product review or store rating is linked only by staff, from the moderation screens (#96).
    private const LINKED_TYPES = ['order', 'return_request', 'special_order', 'product_review', 'store_rating'];

    /**
     * A conversation about a custom order or a wholesale request (one `special_order`
     * table) is the admin's alone (#262): the online manager never lists, opens,
     * answers, claims or hears it. Every other conversation stays shared (#60).
     */
    public const ADMIN_ONLY_LINKED_TYPES = ['special_order'];

    public static function isAdminOnly(?string $linkedType): bool
    {
        return $linkedType !== null && in_array($linkedType, self::ADMIN_ONLY_LINKED_TYPES, true);
    }

    public function isActiveSupportStaff(User $user): bool
    {
        if (! in_array($user->type, self::SUPPORT_STAFF_TYPES, true)) {
            return false;
        }

        if (! $this->isActiveStatus($user->status)) {
            return false;
        }

        $user->loadMissing(['admin', 'storeManager.store']);

        if ($user->type === 'admin') {
            return $user->admin !== null;
        }

        $manager = $user->storeManager;
        if (! $manager || ! $this->isActiveStatus($manager->status)) {
            return false;
        }

        return $manager->store?->system_key === 'online-store';
    }

    public function isActiveCustomer(User $user): bool
    {
        if ($user->type !== 'customers') {
            return false;
        }

        if (! $this->isActiveStatus($user->status)) {
            return false;
        }

        $user->loadMissing('customer');

        return $user->customer !== null;
    }

    public function canAccessSupportChannel(User $user, int $conversationId): bool
    {
        $conversation = Conversation::query()
            ->where('kind', self::KIND)
            ->find($conversationId);

        if (! $conversation) {
            return false;
        }

        if ($this->isActiveSupportStaff($user)) {
            return $user->type === 'admin' || ! self::isAdminOnly($conversation->linked_type);
        }

        return $this->isActiveCustomer($user)
            && (int) $conversation->customer_user_id === (int) $user->id;
    }

    /**
     * @return array{orders: array<int, array<string, mixed>>, return_requests: array<int, array<string, mixed>>, special_orders: array<int, array<string, mixed>>}
     */
    public function linkableRecordsForCustomer(User $customerUser): array
    {
        $customer = $this->requireCustomer($customerUser);

        $orders = Cart::query()
            ->where('customer_id', $customer->id)
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->latest('id')
            ->limit(50)
            ->get()
            ->map(fn (Cart $cart): array => [
                'type' => 'order',
                'id' => $cart->id,
                'reference' => ApiPresenter::orderNumber($cart),
                'status' => ApiPresenter::normalizeOrderStatus($cart->status),
                'created_at' => $cart->created_at?->toISOString(),
            ])
            ->values()
            ->all();

        $returnRequests = CustomerReturnRequest::query()
            ->where('customer_id', $customer->id)
            ->latest('id')
            ->limit(50)
            ->get()
            ->map(fn (CustomerReturnRequest $req): array => [
                'type' => 'return_request',
                'id' => $req->id,
                'reference' => $req->reference_code ?: 'RET-'.$req->id,
                'status' => (string) $req->status,
                'created_at' => $req->created_at?->toISOString(),
            ])
            ->values()
            ->all();

        $specialOrders = SpecialOrder::query()
            ->where('customer_id', $customer->id)
            ->latest('id')
            ->limit(50)
            ->get()
            ->map(fn (SpecialOrder $order): array => [
                'type' => 'special_order',
                'id' => $order->id,
                // A custom order and a wholesale request share the table; the picker names each by its type.
                'order_type' => $order->type ?: SpecialOrder::TYPE_CUSTOM,
                'reference' => '#'.$order->id,
                // What the customer sees, as in SpecialOrderPresenter::forCustomer; never the internal stage.
                'customer_status' => SpecialOrderStatus::forCustomer($order->status),
                'created_at' => $order->created_at?->toISOString(),
            ])
            ->values()
            ->all();

        return [
            'orders' => $orders,
            'return_requests' => $returnRequests,
            'special_orders' => $specialOrders,
        ];
    }

    /**
     * @return array{conversations: array<int, array<string, mixed>>, total_unread_count: int}
     */
    public function listForCustomer(User $customerUser): array
    {
        $this->requireCustomer($customerUser);

        $conversations = Conversation::query()
            ->where('kind', self::KIND)
            ->where('customer_user_id', $customerUser->id)
            ->with([
                'participants' => fn ($q) => $q->where('user_id', $customerUser->id),
                'latestMessage.attachments',
                'latestMessage.sender',
            ])
            ->orderByDesc('last_message_at')
            ->orderByDesc('id')
            ->get();

        $totalUnread = 0;
        $presented = $conversations->map(function (Conversation $conversation) use ($customerUser, &$totalUnread): array {
            $item = $this->presentConversationForCustomer($conversation, $customerUser);
            $totalUnread += $item['unread_count'];

            return $item;
        })->values()->all();

        return [
            'conversations' => $presented,
            'total_unread_count' => $totalUnread,
        ];
    }

    /**
     * @param  array{subject: string, message?: string|null, body?: string|null, description?: string|null, linked_type?: string|null, linked_id?: int|null}  $data
     * @return array{conversation: array<string, mixed>, message: array<string, mixed>}
     */
    public function createFromCustomer(
        User $customerUser,
        array $data,
        ?UploadedFile $image = null,
        ?ContactUs $contactUs = null,
    ): array {
        $customer = $this->requireCustomer($customerUser);
        [$linkedType, $linkedId] = $this->resolveLinkedRecord(
            $customer,
            $data['linked_type'] ?? null,
            isset($data['linked_id']) ? (int) $data['linked_id'] : null,
        );

        $subject = trim((string) ($data['subject'] ?? ''));
        if ($subject === '') {
            throw new HttpException(422, 'Subject is required.');
        }

        $body = $this->normalizeBody($data['body'] ?? $data['message'] ?? null);
        if ($body === null && $image === null) {
            throw new HttpException(422, 'A message must contain text or an image.');
        }

        $storedPath = null;
        if ($image !== null) {
            $storedPath = $this->storeAttachment($image, 'pending');
        }

        try {
            $result = DB::transaction(function () use (
                $customerUser,
                $subject,
                $body,
                $image,
                $storedPath,
                $linkedType,
                $linkedId,
                $contactUs,
            ): array {
                $conversation = Conversation::query()->create([
                    'kind' => self::KIND,
                    'direct_key' => null,
                    'status' => 'open',
                    'created_by_user_id' => $customerUser->id,
                    'customer_user_id' => $customerUser->id,
                    'subject' => $subject,
                    'linked_type' => $linkedType,
                    'linked_id' => $linkedId,
                    'contact_us_id' => $contactUs?->id,
                    'last_message_at' => now(),
                ]);

                $message = ConversationMessage::query()->create([
                    'conversation_id' => $conversation->id,
                    'sender_user_id' => $customerUser->id,
                    'body' => $body,
                ]);
                SpecialRequestFollowUp::afterCustomerMessage($conversation);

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

                $conversation->forceFill([
                    'last_message_at' => $message->created_at ?? now(),
                ])->save();

                $this->upsertReadCursor($conversation->id, $customerUser->id, 'customers', $message->id);

                $staffNotifications = $contactUs !== null && $this->repeatsRecentRequest($conversation, $message)
                    ? []
                    : $this->createStaffNotifications($conversation, $message, $customerUser, 'created');

                return [
                    'conversation' => $conversation,
                    'message' => $message,
                    'staff_notifications' => $staffNotifications,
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
        /** @var array<int, array{user: User, notification: SystemNotification}> $staffNotifications */
        $staffNotifications = $result['staff_notifications'];

        $savedMessage->load(['sender', 'attachments']);
        $savedConversation->load([
            'participants' => fn ($q) => $q->where('user_id', $customerUser->id),
            'latestMessage.attachments',
            'latestMessage.sender',
            'customerUser',
            'claimedBy',
        ]);

        $customerMessage = $this->presentMessageForCustomer($savedMessage, $savedConversation);
        $inboxSummary = $this->presentInboxSummary($savedConversation, $savedMessage->id);

        DB::afterCommit(function () use ($savedConversation, $customerMessage, $inboxSummary, $staffNotifications): void {
            $this->safeBroadcastMessage($savedConversation->id, $customerMessage, $savedConversation->status);
            $this->safeBroadcastInboxUpdate($savedConversation->id, 'created', $inboxSummary);
            $this->safeNotifyUsers($staffNotifications, $savedConversation->id, $customerMessage['id']);
        });

        return [
            'conversation' => $this->presentConversationForCustomer($savedConversation, $customerUser),
            'message' => $customerMessage,
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>, messages: array<int, array<string, mixed>>}
     */
    public function showForCustomer(User $customerUser, int $conversationId): array
    {
        $conversation = $this->findCustomerConversation($customerUser, $conversationId);
        $conversation->load([
            'participants' => fn ($q) => $q->where('user_id', $customerUser->id),
            'latestMessage.attachments',
            'latestMessage.sender',
            'messages.sender',
            'messages.attachments',
        ]);

        return [
            'conversation' => $this->presentConversationForCustomer($conversation, $customerUser),
            'messages' => $conversation->messages
                ->map(fn (ConversationMessage $message): array => $this->presentMessageForCustomer($message, $conversation))
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>, message: array<string, mixed>, reopened: bool}
     */
    public function sendMessageByCustomer(User $customerUser, int $conversationId, ?string $rawBody, ?UploadedFile $image): array
    {
        $conversation = $this->findCustomerConversation($customerUser, $conversationId);
        $body = $this->normalizeBody($rawBody);
        if ($body === null && $image === null) {
            throw new HttpException(422, 'A message must contain text or an image.');
        }

        $storedPath = $image !== null ? $this->storeAttachment($image, (string) $conversation->id) : null;

        try {
            $result = DB::transaction(function () use ($customerUser, $conversation, $body, $image, $storedPath): array {
                SpecialRequestFollowUp::lockLinkedRequest($conversation->linked_type, $conversation->linked_id);
                $locked = Conversation::query()
                    ->whereKey($conversation->id)
                    ->where('kind', self::KIND)
                    ->lockForUpdate()
                    ->firstOrFail();

                $reopened = false;
                if ($locked->status === 'closed') {
                    $locked->forceFill([
                        'status' => 'open',
                        'closed_by_user_id' => null,
                        'closed_at' => null,
                        'claimed_by_user_id' => null,
                        'claimed_at' => null,
                    ]);
                    $reopened = true;
                }

                $message = ConversationMessage::query()->create([
                    'conversation_id' => $locked->id,
                    'sender_user_id' => $customerUser->id,
                    'body' => $body,
                ]);
                SpecialRequestFollowUp::afterCustomerMessage($locked);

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

                $locked->forceFill([
                    'last_message_at' => $message->created_at ?? now(),
                ])->save();

                $staffNotifications = $this->createStaffNotifications(
                    $locked,
                    $message,
                    $customerUser,
                    $reopened ? 'reopened' : 'customer_replied',
                );

                return [
                    'conversation' => $locked,
                    'message' => $message,
                    'reopened' => $reopened,
                    'staff_notifications' => $staffNotifications,
                ];
            }, attempts: 3);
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
        /** @var bool $reopened */
        $reopened = $result['reopened'];
        /** @var array<int, array{user: User, notification: SystemNotification}> $staffNotifications */
        $staffNotifications = $result['staff_notifications'];

        $savedMessage->load(['sender', 'attachments']);
        $savedConversation->load([
            'participants' => fn ($q) => $q->where('user_id', $customerUser->id),
            'latestMessage.attachments',
            'latestMessage.sender',
            'customerUser',
            'claimedBy',
        ]);

        $customerMessage = $this->presentMessageForCustomer($savedMessage, $savedConversation);
        $inboxSummary = $this->presentInboxSummary($savedConversation, $savedMessage->id);
        $eventType = $reopened ? 'reopened' : 'customer_replied';

        DB::afterCommit(function () use ($savedConversation, $customerMessage, $inboxSummary, $eventType, $staffNotifications): void {
            $this->safeBroadcastMessage($savedConversation->id, $customerMessage, $savedConversation->status);
            $this->safeBroadcastInboxUpdate($savedConversation->id, $eventType, $inboxSummary);
            $this->safeNotifyUsers($staffNotifications, $savedConversation->id, $customerMessage['id']);
        });

        return [
            'conversation' => $this->presentConversationForCustomer($savedConversation, $customerUser),
            'message' => $customerMessage,
            'reopened' => $reopened,
        ];
    }

    /**
     * @return array{conversation_id: int, last_read_message_id: int|null, unread_count: int, total_unread_count: int}
     */
    public function markReadForCustomer(User $customerUser, int $conversationId, ?int $requestedLastMessageId = null): array
    {
        $conversation = $this->findCustomerConversation($customerUser, $conversationId);
        $cursor = $this->advanceReadCursor($conversation, $customerUser, $requestedLastMessageId);
        $list = $this->listForCustomer($customerUser);

        return [
            'conversation_id' => $conversation->id,
            'last_read_message_id' => $cursor,
            'unread_count' => $this->unreadCountForUser($conversation->id, $customerUser->id, $cursor),
            'total_unread_count' => $list['total_unread_count'],
        ];
    }

    public function resolveAttachmentForCustomer(User $customerUser, int $conversationId, int $attachmentId): ConversationMessageAttachment
    {
        $conversation = $this->findCustomerConversation($customerUser, $conversationId);

        return $this->findAttachmentInConversation($conversation->id, $attachmentId);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function customersForStaff(User $staffUser): array
    {
        $this->requireSupportStaff($staffUser);

        return User::query()
            ->with('customer')
            ->where('type', 'customers')
            ->orderBy('first_name')
            ->orderBy('last_name')
            ->orderBy('id')
            ->get()
            ->filter(fn (User $user): bool => $this->isActiveCustomer($user))
            ->map(fn (User $user): array => [
                'id' => $user->id,
                'customer_id' => $user->customer?->id,
                'full_name' => ApiPresenter::fullName($user->first_name, $user->last_name) ?: $user->email,
                'email' => $user->email,
                'phone' => $user->phone,
            ])
            ->values()
            ->all();
    }

    /**
     * @return array{conversations: array<int, array<string, mixed>>, total_unread_count: int}
     */
    public function listForStaff(User $staffUser): array
    {
        $this->requireSupportStaff($staffUser);

        $conversations = Conversation::query()
            ->where('kind', self::KIND)
            ->tap(fn ($query) => $this->onlyVisibleTo($query, $staffUser))
            ->with([
                'customerUser',
                'claimedBy',
                'closedBy',
                'participants' => fn ($q) => $q->where('user_id', $staffUser->id),
                'latestMessage.attachments',
                'latestMessage.sender.storeManager.store',
            ])
            ->orderByDesc('last_message_at')
            ->orderByDesc('id')
            ->get();

        $totalUnread = 0;
        $presented = $conversations->map(function (Conversation $conversation) use ($staffUser, &$totalUnread): array {
            $item = $this->presentConversationForStaff($conversation, $staffUser);
            $totalUnread += $item['unread_count'];

            return $item;
        })->values()->all();

        return [
            'conversations' => $presented,
            'total_unread_count' => $totalUnread,
        ];
    }

    /**
     * The conversation that stands for each record of one linked type, as this staff
     * member sees it: the newest open one, else the newest (#262). A customer can start
     * several about one record; the board shows one. Keyed by record id; a record
     * without a conversation is absent.
     *
     * @param  array<int, int>  $linkedIds
     * @return array<int, array{id: int, status: string, unread: int, last_message_at: string|null}>
     */
    public function conversationsLinkedTo(User $staffUser, string $linkedType, array $linkedIds): array
    {
        $this->requireSupportStaff($staffUser);
        if ($linkedIds === []) {
            return [];
        }

        $conversations = Conversation::query()
            ->where('kind', self::KIND)
            ->tap(fn ($query) => $this->onlyVisibleTo($query, $staffUser))
            ->where('linked_type', $linkedType)
            ->whereIn('linked_id', $linkedIds)
            ->with(['participants' => fn ($q) => $q->where('user_id', $staffUser->id)])
            ->get()
            ->sortBy([
                fn (Conversation $a, Conversation $b): int => ($b->status === 'open') <=> ($a->status === 'open'),
                fn (Conversation $a, Conversation $b): int => $b->last_message_at <=> $a->last_message_at,
                fn (Conversation $a, Conversation $b): int => $b->id <=> $a->id,
            ]);

        $linked = [];
        foreach ($conversations as $conversation) {
            $recordId = (int) $conversation->linked_id;
            if (isset($linked[$recordId])) {
                continue;
            }
            $lastReadId = $conversation->participants->first()?->last_read_message_id;
            $linked[$recordId] = [
                'id' => $conversation->id,
                'status' => $conversation->status,
                'unread' => $this->unreadCountForUser($conversation->id, $staffUser->id, $lastReadId),
                'last_message_at' => $conversation->last_message_at?->toISOString(),
            ];
        }

        return $linked;
    }

    /**
     * @param  array{customer_user_id: int, subject: string, body?: string|null, linked_type?: string|null, linked_id?: int|null}  $data
     * @return array{conversation: array<string, mixed>, message: array<string, mixed>}
     */
    public function startByStaff(User $staffUser, array $data, ?UploadedFile $image = null): array
    {
        $this->requireSupportStaff($staffUser);

        // Checked before the record lookup, so a 403/404 difference reveals no order ids.
        if (self::isAdminOnly($data['linked_type'] ?? null) && $staffUser->type !== 'admin') {
            throw new HttpException(403, 'Only an admin can message a customer about this request.');
        }

        $customerUser = User::query()->with('customer')->find((int) $data['customer_user_id']);
        if (! $customerUser || ! $this->isActiveCustomer($customerUser)) {
            throw new HttpException(422, 'Selected customer is not an active registered customer.');
        }

        [$linkedType, $linkedId] = $this->resolveLinkedRecord(
            $customerUser->customer,
            $data['linked_type'] ?? null,
            isset($data['linked_id']) ? (int) $data['linked_id'] : null,
        );

        // A conversation about a custom order or a wholesale request is named after it (spec #245).
        $subject = $linkedType === 'special_order'
            ? $this->specialOrderSubject((int) $linkedId)
            : trim((string) ($data['subject'] ?? ''));
        if ($subject === '') {
            throw new HttpException(422, 'Subject is required.');
        }

        $body = $this->normalizeBody($data['body'] ?? null);
        if ($body === null && $image === null) {
            throw new HttpException(422, 'A message must contain text or an image.');
        }

        $storedPath = $image !== null ? $this->storeAttachment($image, 'proactive') : null;

        try {
            $result = DB::transaction(function () use (
                $staffUser,
                $customerUser,
                $subject,
                $body,
                $image,
                $storedPath,
                $linkedType,
                $linkedId,
            ): array {
                $now = now();
                $conversation = Conversation::query()->create([
                    'kind' => self::KIND,
                    'direct_key' => null,
                    'status' => 'open',
                    'created_by_user_id' => $staffUser->id,
                    'customer_user_id' => $customerUser->id,
                    'subject' => $subject,
                    'claimed_by_user_id' => $staffUser->id,
                    'claimed_at' => $now,
                    'linked_type' => $linkedType,
                    'linked_id' => $linkedId,
                    'last_message_at' => $now,
                ]);

                $message = ConversationMessage::query()->create([
                    'conversation_id' => $conversation->id,
                    'sender_user_id' => $staffUser->id,
                    'body' => $body,
                ]);
                SpecialRequestFollowUp::afterStaffMessage($conversation);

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

                $conversation->forceFill([
                    'last_message_at' => $message->created_at ?? $now,
                ])->save();

                $this->upsertReadCursor($conversation->id, $staffUser->id, (string) $staffUser->type, $message->id);

                return [
                    'conversation' => $conversation,
                    'message' => $message,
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

        $savedMessage->load(['sender.storeManager.store', 'attachments']);
        $savedConversation->load([
            'customerUser',
            'claimedBy',
            'closedBy',
            'participants' => fn ($q) => $q->where('user_id', $staffUser->id),
            'latestMessage.attachments',
            'latestMessage.sender.storeManager.store',
        ]);

        $customerMessage = $this->presentMessageForCustomer($savedMessage, $savedConversation);
        $staffMessage = $this->presentMessageForStaff($savedMessage, $savedConversation);
        $inboxSummary = $this->presentInboxSummary($savedConversation, $savedMessage->id);

        DB::afterCommit(function () use ($savedConversation, $customerMessage, $inboxSummary): void {
            $this->safeBroadcastMessage($savedConversation->id, $customerMessage, $savedConversation->status);
            $this->safeBroadcastInboxUpdate($savedConversation->id, 'created', $inboxSummary);
            if ($savedConversation->customer_user_id) {
                $this->safeBroadcastCustomerInboxUpdate((int) $savedConversation->customer_user_id, $savedConversation->id, 'created');
            }
        });

        return [
            'conversation' => $this->presentConversationForStaff($savedConversation, $staffUser),
            'message' => $staffMessage,
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>, messages: array<int, array<string, mixed>>}
     */
    public function showForStaff(User $staffUser, int $conversationId): array
    {
        $conversation = $this->findStaffSupportConversation($staffUser, $conversationId);
        $conversation->load([
            'customerUser',
            'claimedBy',
            'closedBy',
            'participants' => fn ($q) => $q->where('user_id', $staffUser->id),
            'latestMessage.attachments',
            'latestMessage.sender.storeManager.store',
            'messages.sender.storeManager.store',
            'messages.attachments',
        ]);

        return [
            'conversation' => $this->presentConversationForStaff($conversation, $staffUser),
            'messages' => $conversation->messages
                ->map(fn (ConversationMessage $message): array => $this->presentMessageForStaff($message, $conversation))
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>, message: array<string, mixed>}
     */
    public function sendMessageByStaff(User $staffUser, int $conversationId, ?string $rawBody, ?UploadedFile $image): array
    {
        $this->requireSupportStaff($staffUser);
        $body = $this->normalizeBody($rawBody);
        if ($body === null && $image === null) {
            throw new HttpException(422, 'A message must contain text or an image.');
        }

        $storedPath = $image !== null ? $this->storeAttachment($image, (string) $conversationId) : null;
        // A conversation's link never changes, so it is read before the locks.
        $link = Conversation::query()->whereKey($conversationId)->where('kind', self::KIND)->first(['linked_type', 'linked_id']);

        try {
            $result = DB::transaction(function () use ($staffUser, $conversationId, $body, $image, $storedPath, $link): array {
                SpecialRequestFollowUp::lockLinkedRequest($link?->linked_type, $link?->linked_id);
                $locked = Conversation::query()
                    ->whereKey($conversationId)
                    ->where('kind', self::KIND)
                    ->tap(fn ($query) => $this->onlyVisibleTo($query, $staffUser))
                    ->lockForUpdate()
                    ->first();

                if (! $locked) {
                    throw new HttpException(404, 'Support conversation not found.');
                }

                if ($locked->status === 'closed') {
                    throw new HttpException(409, 'Reopen the conversation before sending a reply.');
                }

                $claimant = $locked->claimed_by_user_id ? User::query()->find($locked->claimed_by_user_id) : null;
                $hasActiveClaimant = $claimant !== null && $this->isActiveSupportStaff($claimant);

                if (! $hasActiveClaimant) {
                    // Auto-claim unclaimed (or inactive-claimant) thread atomically with the first staff reply.
                    $locked->forceFill([
                        'claimed_by_user_id' => $staffUser->id,
                        'claimed_at' => now(),
                    ]);
                } elseif ((int) $claimant->id !== (int) $staffUser->id && $staffUser->type !== 'admin') {
                    throw new HttpException(409, 'This conversation is currently claimed by another support manager.');
                }

                $message = ConversationMessage::query()->create([
                    'conversation_id' => $locked->id,
                    'sender_user_id' => $staffUser->id,
                    'body' => $body,
                ]);
                SpecialRequestFollowUp::afterStaffMessage($locked);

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

                $locked->forceFill([
                    'last_message_at' => $message->created_at ?? now(),
                ])->save();

                return [
                    'conversation' => $locked,
                    'message' => $message,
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

        $savedMessage->load(['sender.storeManager.store', 'attachments']);
        $savedConversation->load([
            'customerUser',
            'claimedBy',
            'closedBy',
            'participants' => fn ($q) => $q->where('user_id', $staffUser->id),
            'latestMessage.attachments',
            'latestMessage.sender.storeManager.store',
        ]);

        $customerMessage = $this->presentMessageForCustomer($savedMessage, $savedConversation);
        $staffMessage = $this->presentMessageForStaff($savedMessage, $savedConversation);
        $inboxSummary = $this->presentInboxSummary($savedConversation, $savedMessage->id);

        DB::afterCommit(function () use ($savedConversation, $customerMessage, $inboxSummary): void {
            $this->safeBroadcastMessage($savedConversation->id, $customerMessage, $savedConversation->status);
            $this->safeBroadcastInboxUpdate($savedConversation->id, 'staff_replied', $inboxSummary);
            if ($savedConversation->customer_user_id) {
                $this->safeBroadcastCustomerInboxUpdate((int) $savedConversation->customer_user_id, $savedConversation->id, 'staff_replied');
            }
        });

        return [
            'conversation' => $this->presentConversationForStaff($savedConversation, $staffUser),
            'message' => $staffMessage,
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>}
     */
    public function claim(User $staffUser, int $conversationId, bool $takeover = false): array
    {
        $this->requireSupportStaff($staffUser);

        $savedConversation = DB::transaction(function () use ($staffUser, $conversationId, $takeover): Conversation {
            $locked = Conversation::query()
                ->whereKey($conversationId)
                ->where('kind', self::KIND)
                ->tap(fn ($query) => $this->onlyVisibleTo($query, $staffUser))
                ->lockForUpdate()
                ->first();

            if (! $locked) {
                throw new HttpException(404, 'Support conversation not found.');
            }

            if ($locked->status === 'closed') {
                throw new HttpException(409, 'Closed conversations cannot be claimed. Reopen it first.');
            }

            if ((int) $locked->claimed_by_user_id === (int) $staffUser->id) {
                return $locked;
            }

            $claimant = $locked->claimed_by_user_id ? User::query()->find($locked->claimed_by_user_id) : null;
            $hasActiveClaimant = $claimant !== null && $this->isActiveSupportStaff($claimant);

            if ($hasActiveClaimant && ! ($takeover && $staffUser->type === 'admin')) {
                throw new HttpException(409, 'This conversation is already claimed by another support manager.');
            }

            $locked->forceFill([
                'claimed_by_user_id' => $staffUser->id,
                'claimed_at' => now(),
            ])->save();

            return $locked;
        });

        $savedConversation->load([
            'customerUser',
            'claimedBy',
            'closedBy',
            'participants' => fn ($q) => $q->where('user_id', $staffUser->id),
            'latestMessage.attachments',
            'latestMessage.sender.storeManager.store',
        ]);

        $inboxSummary = $this->presentInboxSummary($savedConversation);
        DB::afterCommit(function () use ($savedConversation, $inboxSummary): void {
            $this->safeBroadcastInboxUpdate($savedConversation->id, 'claimed', $inboxSummary);
        });

        return [
            'conversation' => $this->presentConversationForStaff($savedConversation, $staffUser),
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>}
     */
    public function release(User $staffUser, int $conversationId): array
    {
        $this->requireSupportStaff($staffUser);

        $savedConversation = DB::transaction(function () use ($staffUser, $conversationId): Conversation {
            $locked = Conversation::query()
                ->whereKey($conversationId)
                ->where('kind', self::KIND)
                ->tap(fn ($query) => $this->onlyVisibleTo($query, $staffUser))
                ->lockForUpdate()
                ->first();

            if (! $locked) {
                throw new HttpException(404, 'Support conversation not found.');
            }

            if ($locked->claimed_by_user_id === null) {
                return $locked;
            }

            if ((int) $locked->claimed_by_user_id !== (int) $staffUser->id && $staffUser->type !== 'admin') {
                throw new HttpException(403, 'Only the claim owner or Admin can release this conversation.');
            }

            $locked->forceFill([
                'claimed_by_user_id' => null,
                'claimed_at' => null,
            ])->save();

            return $locked;
        });

        $savedConversation->load([
            'customerUser',
            'claimedBy',
            'closedBy',
            'participants' => fn ($q) => $q->where('user_id', $staffUser->id),
            'latestMessage.attachments',
            'latestMessage.sender.storeManager.store',
        ]);

        $inboxSummary = $this->presentInboxSummary($savedConversation);
        DB::afterCommit(function () use ($savedConversation, $inboxSummary): void {
            $this->safeBroadcastInboxUpdate($savedConversation->id, 'released', $inboxSummary);
        });

        return [
            'conversation' => $this->presentConversationForStaff($savedConversation, $staffUser),
        ];
    }

    /**
     * @return array{conversation: array<string, mixed>}
     */
    public function updateStatus(User $staffUser, int $conversationId, string $status): array
    {
        $this->requireSupportStaff($staffUser);

        if (! in_array($status, ['open', 'closed'], true)) {
            throw new HttpException(422, 'Status must be open or closed.');
        }

        $savedConversation = DB::transaction(function () use ($staffUser, $conversationId, $status): Conversation {
            $locked = Conversation::query()
                ->whereKey($conversationId)
                ->where('kind', self::KIND)
                ->tap(fn ($query) => $this->onlyVisibleTo($query, $staffUser))
                ->lockForUpdate()
                ->first();

            if (! $locked) {
                throw new HttpException(404, 'Support conversation not found.');
            }

            if ($status === 'closed') {
                $claimant = $locked->claimed_by_user_id ? User::query()->find($locked->claimed_by_user_id) : null;
                $hasActiveClaimant = $claimant !== null && $this->isActiveSupportStaff($claimant);

                if ($hasActiveClaimant && (int) $claimant->id !== (int) $staffUser->id && $staffUser->type !== 'admin') {
                    throw new HttpException(409, 'Only the claim owner or Admin can close this conversation.');
                }

                $locked->forceFill([
                    'status' => 'closed',
                    'closed_by_user_id' => $staffUser->id,
                    'closed_at' => now(),
                    'claimed_by_user_id' => null,
                    'claimed_at' => null,
                ])->save();
            } else {
                // Reopening by staff does not silently claim the conversation.
                $locked->forceFill([
                    'status' => 'open',
                    'closed_by_user_id' => null,
                    'closed_at' => null,
                ])->save();
            }

            return $locked;
        });

        $savedConversation->load([
            'customerUser',
            'claimedBy',
            'closedBy',
            'participants' => fn ($q) => $q->where('user_id', $staffUser->id),
            'latestMessage.attachments',
            'latestMessage.sender.storeManager.store',
        ]);

        $inboxSummary = $this->presentInboxSummary($savedConversation);
        $eventType = $status === 'closed' ? 'closed' : 'reopened';
        DB::afterCommit(function () use ($savedConversation, $eventType, $inboxSummary): void {
            $this->safeBroadcastInboxUpdate($savedConversation->id, $eventType, $inboxSummary);
            if ($savedConversation->customer_user_id) {
                $this->safeBroadcastCustomerInboxUpdate((int) $savedConversation->customer_user_id, $savedConversation->id, $eventType);
            }
        });

        return [
            'conversation' => $this->presentConversationForStaff($savedConversation, $staffUser),
        ];
    }

    /**
     * @return array{conversation_id: int, last_read_message_id: int|null, unread_count: int, total_unread_count: int}
     */
    public function markReadForStaff(User $staffUser, int $conversationId, ?int $requestedLastMessageId = null): array
    {
        $conversation = $this->findStaffSupportConversation($staffUser, $conversationId);
        $cursor = $this->advanceReadCursor($conversation, $staffUser, $requestedLastMessageId);

        $link = $this->staffNotificationLink($staffUser, $conversation->id);
        SystemNotification::query()
            ->where('user_id', $staffUser->id)
            ->where('type', 'message')
            ->where('link', $link)
            ->where('is_read', false)
            ->update(['is_read' => true]);

        $list = $this->listForStaff($staffUser);

        return [
            'conversation_id' => $conversation->id,
            'last_read_message_id' => $cursor,
            'unread_count' => $this->unreadCountForUser($conversation->id, $staffUser->id, $cursor),
            'total_unread_count' => $list['total_unread_count'],
        ];
    }

    public function resolveAttachmentForStaff(User $staffUser, int $conversationId, int $attachmentId): ConversationMessageAttachment
    {
        $conversation = $this->findStaffSupportConversation($staffUser, $conversationId);

        return $this->findAttachmentInConversation($conversation->id, $attachmentId);
    }

    private function requireCustomer(User $user): Customer
    {
        if (! $this->isActiveCustomer($user)) {
            throw new HttpException(403, 'Customer account is required.');
        }

        return $user->customer;
    }

    private function requireSupportStaff(User $user): void
    {
        if (! $this->isActiveSupportStaff($user)) {
            throw new HttpException(403, 'You do not have permission to access customer support.');
        }
    }

    /**
     * Leaves out the admin-only conversations for a staff member who is not an admin.
     * A hidden conversation then reads as missing (404), like one that does not exist.
     *
     * @param  Builder<Conversation>  $query
     */
    private function onlyVisibleTo($query, User $staffUser): void
    {
        if ($staffUser->type === 'admin') {
            return;
        }

        $query->where(fn ($visible) => $visible
            ->whereNull('linked_type')
            ->orWhereNotIn('linked_type', self::ADMIN_ONLY_LINKED_TYPES));
    }

    private function findCustomerConversation(User $customerUser, int $conversationId): Conversation
    {
        $this->requireCustomer($customerUser);

        $conversation = Conversation::query()
            ->where('kind', self::KIND)
            ->find($conversationId);

        if (! $conversation || (int) $conversation->customer_user_id !== (int) $customerUser->id) {
            throw new HttpException(403, 'You do not have access to this conversation.');
        }

        return $conversation;
    }

    private function findStaffSupportConversation(User $staffUser, int $conversationId): Conversation
    {
        $this->requireSupportStaff($staffUser);

        $conversation = Conversation::query()
            ->where('kind', self::KIND)
            ->tap(fn ($query) => $this->onlyVisibleTo($query, $staffUser))
            ->find($conversationId);

        if (! $conversation) {
            throw new HttpException(404, 'Support conversation not found.');
        }

        return $conversation;
    }

    private function findAttachmentInConversation(int $conversationId, int $attachmentId): ConversationMessageAttachment
    {
        $attachment = ConversationMessageAttachment::query()
            ->whereKey($attachmentId)
            ->whereHas('message', fn ($query) => $query->where('conversation_id', $conversationId))
            ->first();

        if (! $attachment) {
            throw new HttpException(404, 'Attachment not found.');
        }

        if (! Storage::disk($attachment->disk)->exists($attachment->path)) {
            throw new HttpException(404, 'Attachment file is unavailable.');
        }

        return $attachment;
    }

    /**
     * @return array{0: string|null, 1: int|null}
     */
    private function resolveLinkedRecord(Customer $customer, ?string $linkedType, ?int $linkedId): array
    {
        if ($linkedType === null && $linkedId === null) {
            return [null, null];
        }

        if ($linkedType === null || $linkedId === null) {
            throw new HttpException(422, 'Both linked_type and linked_id are required together.');
        }

        if (! in_array($linkedType, self::LINKED_TYPES, true)) {
            throw new HttpException(422, 'Invalid linked record type.');
        }

        $record = match ($linkedType) {
            'order' => Cart::query()
                ->whereKey($linkedId)
                ->whereNotNull('status')
                ->where('status', '!=', 'in-progres')
                ->first(),
            'return_request' => CustomerReturnRequest::query()->whereKey($linkedId)->first(),
            'special_order' => SpecialOrder::query()->whereKey($linkedId)->first(),
            'product_review' => RateFeedbackProduct::query()->whereKey($linkedId)->first(),
            'store_rating' => RateFeedback::query()->whereKey($linkedId)->first(),
        };

        if (! $record) {
            throw new HttpException(404, 'Linked record not found.');
        }

        if ((int) $record->customer_id !== (int) $customer->id) {
            throw new HttpException(403, 'You can only link your own records.');
        }

        return [$linkedType, (int) $record->id];
    }

    private function advanceReadCursor(Conversation $conversation, User $actor, ?int $requestedLastMessageId): ?int
    {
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
            $maxId = ConversationMessage::query()
                ->where('conversation_id', $conversation->id)
                ->max('id');
            $targetMessageId = $maxId !== null ? (int) $maxId : null;
        }

        if ($targetMessageId === null) {
            return ConversationParticipant::query()
                ->where('conversation_id', $conversation->id)
                ->where('user_id', $actor->id)
                ->value('last_read_message_id');
        }

        return $this->upsertReadCursor($conversation->id, $actor->id, (string) $actor->type, $targetMessageId);
    }

    private function upsertReadCursor(int $conversationId, int $userId, string $roleSnapshot, int $targetMessageId): int
    {
        return DB::transaction(function () use ($conversationId, $userId, $roleSnapshot, $targetMessageId): int {
            try {
                ConversationParticipant::query()->firstOrCreate(
                    ['conversation_id' => $conversationId, 'user_id' => $userId],
                    ['role_snapshot' => $roleSnapshot, 'last_read_message_id' => $targetMessageId],
                );
            } catch (QueryException) {
                // Concurrent first-time insert won the unique constraint; continue to monotonic update.
            }

            ConversationParticipant::query()
                ->where('conversation_id', $conversationId)
                ->where('user_id', $userId)
                ->where(function ($query) use ($targetMessageId): void {
                    $query->whereNull('last_read_message_id')
                        ->orWhere('last_read_message_id', '<', $targetMessageId);
                })
                ->update(['last_read_message_id' => $targetMessageId, 'updated_at' => now()]);

            return (int) ConversationParticipant::query()
                ->where('conversation_id', $conversationId)
                ->where('user_id', $userId)
                ->value('last_read_message_id');
        });
    }

    /**
     * The same contact message sent again, by a second click or a retry, opens its own
     * conversation in the inbox but does not ring the bell twice.
     */
    private function repeatsRecentRequest(Conversation $conversation, ConversationMessage $message): bool
    {
        $imageSize = $message->attachments()->value('size_bytes');

        return Conversation::query()
            ->where($conversation->only(['kind', 'customer_user_id', 'subject', 'linked_type', 'linked_id']))
            ->where('created_by_user_id', $conversation->customer_user_id)
            ->where('id', '<', $conversation->id)
            ->where('created_at', '>=', now()->subMinutes(self::REPEATED_REQUEST_MINUTES))
            ->get()
            ->contains(function (Conversation $earlier) use ($message, $imageSize): bool {
                $opening = $earlier->messages()->oldest('id')->first();

                return $opening !== null
                    && $opening->body === $message->body
                    && $opening->attachments()->value('size_bytes') === $imageSize;
            });
    }

    /**
     * @return array<int, array{user: User, notification: SystemNotification}>
     */
    private function createStaffNotifications(Conversation $conversation, ConversationMessage $message, User $customerUser, string $eventType): array
    {
        $customerName = ApiPresenter::fullName($customerUser->first_name, $customerUser->last_name) ?: $customerUser->email;
        $preview = $message->body !== null ? Str::limit($message->body, 140) : null;
        $title = match ($eventType) {
            'reopened' => 'إعادة فتح محادثة دعم من ',
            'created' => 'محادثة دعم جديدة من ',
            default => 'رد جديد في دعم العملاء من ',
        }.StaffText::name($customerName);

        $staffUsers = $this->activeSupportStaffUsers()
            ->filter(fn (User $staff): bool => $staff->type === 'admin' || ! self::isAdminOnly($conversation->linked_type));
        $created = [];

        foreach ($staffUsers as $staff) {
            $notification = SystemNotification::record(StaffNotificationKind::SupportMessage, [
                'event' => $eventType,
                'customer' => $customerName,
                'preview' => $preview,
            ], [
                'audience' => $staff->type,
                'store_id' => null,
                'user_id' => $staff->id,
                'type' => 'message',
                'title' => $title,
                'description' => $preview ?? 'أرسل صورة مرفقة في محادثة دعم.',
                'link' => $this->staffNotificationLink($staff, $conversation->id),
            ]);

            $created[] = [
                'user' => $staff,
                'notification' => $notification,
            ];
        }

        return $created;
    }

    /**
     * @return Collection<int, User>
     */
    private function activeSupportStaffUsers(): Collection
    {
        return User::query()
            ->with(['admin', 'storeManager.store'])
            ->whereIn('type', self::SUPPORT_STAFF_TYPES)
            ->get()
            ->filter(fn (User $user): bool => $this->isActiveSupportStaff($user))
            ->values();
    }

    private function staffNotificationLink(User $recipient, int $conversationId): string
    {
        $prefix = $recipient->type === 'admin' ? '/admin/' : '/store/';

        return $prefix.'?page=messages&tab=support&conversation='.$conversationId;
    }

    private function storeAttachment(UploadedFile $image, string $folder): string
    {
        $extension = strtolower($image->guessExtension() ?: $image->getClientOriginalExtension() ?: 'png');
        $storedPath = $image->storeAs(
            'private/support-conversations/'.$folder,
            Str::uuid()->toString().'.'.$extension,
            'local',
        );

        if (! is_string($storedPath) || $storedPath === '') {
            throw new HttpException(500, 'Unable to store message attachment.');
        }

        return $storedPath;
    }

    private function normalizeBody(?string $rawBody): ?string
    {
        if (! is_string($rawBody)) {
            return null;
        }
        $trimmed = trim($rawBody);

        return $trimmed === '' ? null : $trimmed;
    }

    private function isActiveStatus(?string $status): bool
    {
        $normalized = strtolower(trim((string) ($status ?? 'active')));

        return in_array($normalized, ['active', 'نشط', 'مفعل'], true);
    }

    private function unreadCountForUser(int $conversationId, int $userId, ?int $lastReadMessageId): int
    {
        return ConversationMessage::query()
            ->where('conversation_id', $conversationId)
            ->where('sender_user_id', '!=', $userId)
            ->when($lastReadMessageId !== null, fn ($query) => $query->where('id', '>', $lastReadMessageId))
            ->count();
    }

    /** «طلب مخصص #12» or «طلب جملة #12»: the subject of a conversation about that request. */
    private function specialOrderSubject(int $specialOrderId): string
    {
        $type = SpecialOrder::query()->whereKey($specialOrderId)->value('type');

        return SpecialOrder::typeLabel($type).' #'.$specialOrderId;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function presentLinkedRecord(Conversation $conversation): ?array
    {
        if (! $conversation->linked_type || ! $conversation->linked_id) {
            return null;
        }

        $reference = match ($conversation->linked_type) {
            'order' => '#'.$conversation->linked_id,
            'return_request' => CustomerReturnRequest::query()->whereKey($conversation->linked_id)->value('reference_code') ?: 'RET-'.$conversation->linked_id,
            'special_order' => '#'.$conversation->linked_id,
            'product_review' => RateFeedbackProduct::query()->with('product')->find($conversation->linked_id)?->product?->name ?: '#'.$conversation->linked_id,
            default => '#'.$conversation->linked_id,
        };

        $record = [
            'type' => $conversation->linked_type,
            'id' => (int) $conversation->linked_id,
            'reference' => $reference,
        ];

        // A custom order and a wholesale request share the table; the label tells them apart.
        if ($conversation->linked_type === 'special_order') {
            $record['order_type'] = SpecialOrder::query()->whereKey($conversation->linked_id)->value('type') ?: SpecialOrder::TYPE_CUSTOM;
        }

        return $record;
    }

    /**
     * @return array<string, mixed>
     */
    private function presentConversationForCustomer(Conversation $conversation, User $customerUser): array
    {
        $participant = $conversation->participants->firstWhere('user_id', $customerUser->id);
        $lastReadId = $participant?->last_read_message_id;
        $latestMessage = $conversation->latestMessage;

        return [
            'id' => $conversation->id,
            'kind' => $conversation->kind,
            'subject' => $conversation->subject ?: 'محادثة دعم',
            'status' => $conversation->status,
            'linked_record' => $this->presentLinkedRecord($conversation),
            'last_message_at' => $conversation->last_message_at?->toISOString(),
            'unread_count' => $this->unreadCountForUser($conversation->id, $customerUser->id, $lastReadId),
            'last_read_message_id' => $lastReadId,
            'support_identity' => [
                'ar' => self::SUPPORT_TEAM_AR,
                'en' => self::SUPPORT_TEAM_EN,
            ],
            'last_message' => $latestMessage ? $this->presentMessageForCustomer($latestMessage, $conversation) : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentConversationForStaff(Conversation $conversation, User $staffUser): array
    {
        $participant = $conversation->participants->firstWhere('user_id', $staffUser->id);
        $lastReadId = $participant?->last_read_message_id;
        $latestMessage = $conversation->latestMessage;
        $customerUser = $conversation->customerUser;
        $claimedBy = $conversation->claimedBy;

        return [
            'id' => $conversation->id,
            'kind' => $conversation->kind,
            'subject' => $conversation->subject ?: 'محادثة دعم',
            'status' => $conversation->status,
            'linked_record' => $this->presentLinkedRecord($conversation),
            'customer' => $customerUser ? [
                'id' => $customerUser->id,
                'full_name' => ApiPresenter::fullName($customerUser->first_name, $customerUser->last_name) ?: $customerUser->email,
                'email' => $customerUser->email,
                'phone' => $customerUser->phone,
            ] : null,
            'claimed_by' => $claimedBy ? [
                'id' => $claimedBy->id,
                'full_name' => ApiPresenter::fullName($claimedBy->first_name, $claimedBy->last_name) ?: $claimedBy->email,
                'role' => $claimedBy->type,
            ] : null,
            'claimed_at' => $conversation->claimed_at?->toISOString(),
            'closed_at' => $conversation->closed_at?->toISOString(),
            'last_message_at' => $conversation->last_message_at?->toISOString(),
            'unread_count' => $this->unreadCountForUser($conversation->id, $staffUser->id, $lastReadId),
            'last_read_message_id' => $lastReadId,
            'last_message' => $latestMessage ? $this->presentMessageForStaff($latestMessage, $conversation) : null,
        ];
    }

    /**
     * Customer-safe message payload: NEVER exposes internal staff user ID, name, or email.
     *
     * @return array<string, mixed>
     */
    private function presentMessageForCustomer(ConversationMessage $message, Conversation $conversation): array
    {
        $isCustomerSender = (int) $message->sender_user_id === (int) $conversation->customer_user_id;

        return [
            'id' => $message->id,
            'conversation_id' => $conversation->id,
            'sender_role' => $isCustomerSender ? 'customer' : 'support_team',
            'sender_display_name' => $isCustomerSender
                ? (ApiPresenter::fullName($message->sender?->first_name, $message->sender?->last_name) ?: 'أنت')
                : self::SUPPORT_TEAM_AR,
            'sender_display_name_en' => $isCustomerSender
                ? (ApiPresenter::fullName($message->sender?->first_name, $message->sender?->last_name) ?: 'You')
                : self::SUPPORT_TEAM_EN,
            'body' => $message->body,
            'attachments' => $message->attachments
                ->map(fn (ConversationMessageAttachment $attachment): array => [
                    'id' => $attachment->id,
                    'original_name' => $attachment->original_name,
                    'mime_type' => $attachment->mime_type,
                    'size_bytes' => $attachment->size_bytes,
                    'url' => '/api/customers/support-conversations/'.$conversation->id.'/attachments/'.$attachment->id,
                ])
                ->values()
                ->all(),
            'created_at' => $message->created_at?->toISOString(),
        ];
    }

    /**
     * Staff-visible message payload: retains actual internal sender identity.
     *
     * @return array<string, mixed>
     */
    private function presentMessageForStaff(ConversationMessage $message, Conversation $conversation): array
    {
        $isCustomerSender = (int) $message->sender_user_id === (int) $conversation->customer_user_id;
        $sender = $message->sender;

        return [
            'id' => $message->id,
            'conversation_id' => $conversation->id,
            'sender_user_id' => $message->sender_user_id,
            'sender_role' => $isCustomerSender ? 'customer' : 'support_team',
            'sender' => $sender ? [
                'id' => $sender->id,
                'full_name' => ApiPresenter::fullName($sender->first_name, $sender->last_name) ?: $sender->email,
                'email' => $sender->email,
                'role' => $sender->type,
            ] : null,
            'body' => $message->body,
            'attachments' => $message->attachments
                ->map(fn (ConversationMessageAttachment $attachment): array => [
                    'id' => $attachment->id,
                    'original_name' => $attachment->original_name,
                    'mime_type' => $attachment->mime_type,
                    'size_bytes' => $attachment->size_bytes,
                    'url' => '/api/staff/support-conversations/'.$conversation->id.'/attachments/'.$attachment->id,
                ])
                ->values()
                ->all(),
            'created_at' => $message->created_at?->toISOString(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentInboxSummary(Conversation $conversation, ?int $messageId = null): array
    {
        return [
            'conversation_id' => $conversation->id,
            'status' => $conversation->status,
            'claimed_by_user_id' => $conversation->claimed_by_user_id,
            'claimed_by_name' => $conversation->claimedBy
                ? (ApiPresenter::fullName($conversation->claimedBy->first_name, $conversation->claimedBy->last_name) ?: $conversation->claimedBy->email)
                : null,
            'last_message_at' => $conversation->last_message_at?->toISOString(),
            'message_id' => $messageId,
        ];
    }

    /**
     * @param  array<string, mixed>  $customerMessage
     */
    private function safeBroadcastMessage(int $conversationId, array $customerMessage, string $status): void
    {
        try {
            broadcast(new SupportMessageSent($conversationId, $customerMessage, $status));
        } catch (Throwable $exception) {
            Log::error('SupportConversationService.safeBroadcastMessage: failed to broadcast support message', [
                'conversation_id' => $conversationId,
                'message_id' => $customerMessage['id'] ?? null,
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $summary
     */
    private function safeBroadcastInboxUpdate(int $conversationId, string $eventType, array $summary): void
    {
        try {
            broadcast(new SupportConversationUpdated($conversationId, $eventType, $summary));
        } catch (Throwable $exception) {
            Log::error('SupportConversationService.safeBroadcastInboxUpdate: failed to broadcast inbox update', [
                'conversation_id' => $conversationId,
                'event_type' => $eventType,
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);
        }
    }

    private function safeBroadcastCustomerInboxUpdate(int $customerUserId, int $conversationId, string $eventType): void
    {
        try {
            broadcast(new CustomerSupportInboxUpdated($customerUserId, $conversationId, $eventType));
        } catch (Throwable $exception) {
            Log::error('SupportConversationService.safeBroadcastCustomerInboxUpdate: failed to broadcast customer inbox update', [
                'customer_user_id' => $customerUserId,
                'conversation_id' => $conversationId,
                'event_type' => $eventType,
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);
        }
    }

    /**
     * @param  array<int, array{user: User, notification: SystemNotification}>  $staffNotifications
     */
    private function safeNotifyUsers(array $staffNotifications, int $conversationId, int $messageId): void
    {
        foreach ($staffNotifications as $entry) {
            /** @var User $recipient */
            $recipient = $entry['user'];
            /** @var SystemNotification $notification */
            $notification = $entry['notification'];

            try {
                $recipient->notify(new SupportMessageReceivedNotification([
                    'notification_id' => $notification->id,
                    'conversation_id' => $conversationId,
                    'message_id' => $messageId,
                    'title' => $notification->title,
                    'description' => $notification->description,
                    'link' => $notification->link,
                    'created_at' => $notification->created_at?->toISOString(),
                ]));
            } catch (Throwable $exception) {
                Log::error('SupportConversationService.safeNotifyUsers: failed to broadcast support notification', [
                    'conversation_id' => $conversationId,
                    'message_id' => $messageId,
                    'recipient_user_id' => $recipient->id,
                    'exception_class' => $exception::class,
                    'file' => $exception->getFile(),
                    'line' => $exception->getLine(),
                ]);
            }
        }
    }
}
