<?php

namespace App\Services\messaging;

use App\Events\FulfillmentMessageSent;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\Store;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FulfillmentMessageService
{
    /**
     * @return array{threads: array<int, array<string, mixed>>}
     */
    public function listForStaff(User $actor): array
    {
        $query = $this->scopedAllocationsQuery($actor)
            ->with([
                'store',
                'productCart.product',
                'productCart.cart',
                'messages' => fn ($q) => $q->orderBy('id'),
            ])
            ->latest('id');

        $warehouseId = Store::query()->where('system_key', 'central-warehouse')->value('id');

        $threads = $query->get()
            ->map(fn (OrderItemAllocation $allocation): array => $this->presentThread($allocation, $actor, $warehouseId ? (int) $warehouseId : null))
            ->sortByDesc(fn (array $thread): string => (string) ($thread['last_message_at'] ?? $thread['updated_at'] ?? ''))
            ->values()
            ->all();

        return [
            'threads' => $threads,
        ];
    }

    /**
     * @return array{message: array<string, mixed>, thread: array<string, mixed>}
     */
    public function sendMessage(User $actor, int $allocationId, string $rawBody): array
    {
        $body = trim($rawBody);
        if ($body === '') {
            throw new HttpException(422, 'Message body is required.');
        }

        $allocation = OrderItemAllocation::query()
            ->with(['store', 'productCart.product', 'productCart.cart'])
            ->find($allocationId);

        if (! $allocation || ! $allocation->productCart?->cart) {
            throw new HttpException(404, 'Order fulfillment task not found.');
        }

        $this->assertCanAccessAllocation($actor, $allocation);

        $actorName = ApiPresenter::fullName($actor->first_name, $actor->last_name) ?: $actor->email;

        $message = OrderFulfillmentMessage::query()->create([
            'order_item_allocation_id' => $allocation->id,
            'actor_user_id' => $actor->id,
            'actor_name' => $actorName,
            'body' => $body,
        ]);

        $this->announce((int) $allocation->id, (int) $message->id);

        $allocation->load([
            'store',
            'productCart.product',
            'productCart.cart',
            'messages' => fn ($q) => $q->orderBy('id'),
        ]);

        $warehouseId = Store::query()->where('system_key', 'central-warehouse')->value('id');

        return [
            'message' => $this->presentMessage($message),
            'thread' => $this->presentThread($allocation, $actor, $warehouseId ? (int) $warehouseId : null),
        ];
    }

    /**
     * Tells the task's staff that a message arrived. A broadcast failure never undoes the saved
     * message: the thread still shows it on the next load.
     */
    public function announce(int $allocationId, int $messageId): void
    {
        try {
            broadcast(new FulfillmentMessageSent($allocationId, $messageId));
        } catch (Throwable $exception) {
            Log::error('FulfillmentMessageService.announce: failed to broadcast fulfillment message event', [
                'allocation_id' => $allocationId,
                'message_id' => $messageId,
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);
        }
    }

    private function scopedAllocationsQuery(User $actor): Builder
    {
        $query = OrderItemAllocation::query()
            ->where('fulfillment_status', '!=', 'replaced')
            ->whereHas('productCart.cart', fn ($q) => $q
                ->whereNotNull('status')
                ->where('status', '!=', 'in-progres'));

        if ($actor->type === 'store-manager') {
            $store = $actor->storeManager?->store;
            if (! $store) {
                throw new HttpException(403, 'Branch store assignment is required.');
            }

            return $query->where('store_id', $store->id);
        }

        if ($actor->type === 'online-manager') {
            if ($actor->storeManager?->store?->system_key !== 'online-store') {
                throw new HttpException(403, 'Online store assignment is required.');
            }

            return $query;
        }

        if ($actor->type === 'admin') {
            return $query;
        }

        throw new HttpException(403, 'You do not have access to fulfillment messages.');
    }

    private function assertCanAccessAllocation(User $actor, OrderItemAllocation $allocation): void
    {
        if ($actor->type === 'admin') {
            return;
        }

        if ($actor->type === 'online-manager') {
            if ($actor->storeManager?->store?->system_key !== 'online-store') {
                throw new HttpException(403, 'Online store assignment is required.');
            }

            return;
        }

        if ($actor->type === 'store-manager') {
            $store = $actor->storeManager?->store;
            if (! $store || (int) $allocation->store_id !== (int) $store->id) {
                throw new HttpException(403, 'You can only access fulfillment tasks assigned to your branch.');
            }

            return;
        }

        throw new HttpException(403, 'You do not have access to this fulfillment task.');
    }

    /**
     * Never exposes customer PII (name, email, phone) in fulfillment task threads.
     *
     * @return array<string, mixed>
     */
    private function presentThread(OrderItemAllocation $allocation, User $actor, ?int $warehouseId): array
    {
        $order = $allocation->productCart->cart;
        $productName = $allocation->productCart->product_snapshot['name']
            ?? $allocation->productCart->product?->name
            ?? 'منتج غير متاح';

        $isWarehouse = $warehouseId !== null && (int) $allocation->store_id === $warehouseId;

        if ($actor->type === 'admin') {
            $scope = $isWarehouse ? 'warehouse' : 'intervention';
            $taskLink = $isWarehouse
                ? "/admin/?page=warehouse-fulfillment&allocation={$allocation->id}&order={$order->id}"
                : "/admin/?page=orders&order={$order->id}&allocation={$allocation->id}";
            $targetPage = $isWarehouse ? 'warehouse-fulfillment' : 'orders';
        } elseif ($actor->type === 'online-manager') {
            $scope = 'online';
            $taskLink = "/store/?page=online-orders&order={$order->id}&allocation={$allocation->id}";
            $targetPage = 'online-orders';
        } else {
            $scope = 'branch';
            $taskLink = "/store/?page=order-fulfillment-tasks&allocation={$allocation->id}&order={$order->id}";
            $targetPage = 'order-fulfillment-tasks';
        }

        $messages = $allocation->messages
            ->map(fn (OrderFulfillmentMessage $message): array => $this->presentMessage($message))
            ->values()
            ->all();

        $lastMessage = $allocation->messages->last();

        return [
            'allocation_id' => $allocation->id,
            'order_id' => $order->id,
            'order_number' => ApiPresenter::orderNumber($order),
            'product_name' => $productName,
            'quantity' => (int) $allocation->quantity,
            'source_store_id' => (int) $allocation->store_id,
            'source_store_name' => $allocation->store?->name,
            'source_store_kind' => $allocation->store?->kind,
            'fulfillment_status' => $allocation->fulfillment_status,
            'scope' => $scope,
            'task_link' => $taskLink,
            'target_page' => $targetPage,
            'message_count' => count($messages),
            'last_message_at' => $lastMessage?->created_at?->toISOString(),
            'updated_at' => $allocation->updated_at?->toISOString(),
            'messages' => $messages,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentMessage(OrderFulfillmentMessage $message): array
    {
        return [
            'id' => $message->id,
            'allocation_id' => $message->order_item_allocation_id,
            'sender_user_id' => $message->actor_user_id,
            'sender_name' => $message->actor_name,
            'body' => $message->body,
            'created_at' => $message->created_at?->toISOString(),
        ];
    }
}
