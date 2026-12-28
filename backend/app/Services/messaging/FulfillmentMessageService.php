<?php

namespace App\Services\messaging;

use App\Events\FulfillmentMessageSent;
use App\Http\Resources\Messaging\FulfillmentMessageResource;
use App\Http\Resources\Messaging\FulfillmentThreadResource;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\Store;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FulfillmentMessageService
{
    /**
     * The tasks that somebody wrote about, whatever became of them, and those whose order is still open. A finished
     * task without a message has nothing to read and nobody to write to.
     *
     * @return array{threads: array<int, array<string, mixed>>}
     */
    public function listForStaff(User $actor): array
    {
        // A shipped or closed order has nothing left to prepare.
        $finished = ApiPresenter::orderStatusAliases(ApiPresenter::CLOSED_ORDER_STATUSES);
        $query = $this->scopedAllocationsQuery($actor)
            ->where(fn (Builder $tasks) => $tasks
                ->whereHas('messages')
                ->orWhereHas('productCart.cart', fn ($orders) => $orders->whereNotIn('status', $finished)))
            ->with([
                'store',
                'productCart.product',
                'productCart.cart',
                'messages' => fn ($q) => $q->orderBy('id'),
            ])
            ->latest('id');

        $warehouseId = Store::query()->where('system_key', 'central-warehouse')->value('id');

        $threads = $query->get()
            ->map(fn (OrderItemAllocation $allocation): array => FulfillmentThreadResource::make($allocation, $actor, $warehouseId ? (int) $warehouseId : null)->resolve())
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

        $actorName = $actor->nameOrEmail();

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
            'message' => FulfillmentMessageResource::make($message)->resolve(),
            'thread' => FulfillmentThreadResource::make($allocation, $actor, $warehouseId ? (int) $warehouseId : null)->resolve(),
        ];
    }

    /**
     * Tells the task's staff that a message arrived, once it is saved. A broadcast failure never undoes the saved
     * message: the thread still shows it on the next load.
     */
    public function announce(int $allocationId, int $messageId): void
    {
        DB::afterCommit(function () use ($allocationId, $messageId): void {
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
        });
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
}
