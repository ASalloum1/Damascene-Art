<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * Never exposes customer PII (name, email, phone) in fulfillment task threads.
 *
 * @mixin OrderItemAllocation
 */
class FulfillmentThreadResource extends ApiResource
{
    public function __construct(
        OrderItemAllocation $allocation,
        private readonly User $reader,
        private readonly ?int $warehouseId,
    ) {
        parent::__construct($allocation);
    }

    public function toArray(Request $request): array
    {
        $order = $this->productCart->cart;
        $productName = $this->productCart->product_snapshot['name']
            ?? $this->productCart->product?->name
            ?? 'منتج غير متاح';

        $isWarehouse = $this->warehouseId !== null && (int) $this->store_id === $this->warehouseId;

        if ($this->reader->type === 'admin') {
            $scope = $isWarehouse ? 'warehouse' : 'intervention';
            $taskLink = $isWarehouse
                ? "/admin/?page=warehouse-fulfillment&allocation={$this->id}&order={$order->id}"
                : "/admin/?page=orders&order={$order->id}&allocation={$this->id}";
            $targetPage = $isWarehouse ? 'warehouse-fulfillment' : 'orders';
        } elseif ($this->reader->type === 'online-manager') {
            $scope = 'online';
            $taskLink = "/store/?page=online-orders&order={$order->id}&allocation={$this->id}";
            $targetPage = 'online-orders';
        } else {
            $scope = 'branch';
            $taskLink = "/store/?page=order-fulfillment-tasks&allocation={$this->id}&order={$order->id}";
            $targetPage = 'order-fulfillment-tasks';
        }

        $messages = $this->messages
            ->map(fn (OrderFulfillmentMessage $message): array => FulfillmentMessageResource::make($message)->resolve())
            ->values()
            ->all();

        $lastMessage = $this->messages->last();

        return [
            'allocation_id' => $this->id,
            'order_id' => $order->id,
            'order_number' => ApiPresenter::orderNumber($order),
            /** @var string */
            'product_name' => $productName,
            'quantity' => (int) $this->quantity,
            'source_store_id' => (int) $this->store_id,
            'source_store_name' => $this->store?->name,
            'source_store_kind' => $this->store?->kind,
            'fulfillment_status' => $this->fulfillment_status,
            'scope' => $scope,
            'task_link' => $taskLink,
            'target_page' => $targetPage,
            'message_count' => count($messages),
            'last_message_at' => $lastMessage?->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
            'messages' => $messages,
        ];
    }
}
