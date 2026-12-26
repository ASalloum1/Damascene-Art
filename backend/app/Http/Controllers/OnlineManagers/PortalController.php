<?php

namespace App\Http\Controllers\OnlineManagers;

use App\Http\Controllers\Concerns\ManagesCoupons;
use App\Http\Controllers\Concerns\ManagesReviews;
use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Http\Requests\DailyLogRequest;
use App\Http\Requests\ReceiveRefusedParcelRequest;
use App\Models\OrderRefusal;
use App\Models\Shipping;
use App\Models\Store;
use App\Rules\UniqueEmail;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\DailyStockLogService;
use App\Services\backoffice\DashboardService;
use App\Services\backoffice\ProductRequestService;
use App\Services\online\OnlineInventoryService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\OrderRefusalService;
use App\Services\online\RefusedParcelService;
use App\Services\returns\CustomerReturnRequestService;
use App\Services\shared\ProductNameTranslator;
use App\Services\treasury\BranchSettlementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PortalController extends Controller
{
    use ManagesCoupons;
    use ManagesReviews;
    use ValidatesApiRequests;

    public function __construct(
        private readonly BackofficeService $backofficeService,
        private readonly DailyStockLogService $dailyStockLogService,
        private readonly DashboardService $dashboardService,
        private readonly OnlineInventoryService $onlineInventoryService,
        private readonly ProductRequestService $productRequestService,
        private readonly OnlineOrderFulfillmentService $orderFulfillmentService,
        private readonly CustomerReturnRequestService $returnRequestService,
        private readonly BranchSettlementService $branchSettlementService,
        private readonly OrderRefusalService $orderRefusalService,
    ) {}

    public function dashboard(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => $this->dashboardService->forOnline($request->user()), 'Dashboard retrieved successfully.', 'Unable to retrieve dashboard right now.');
    }

    public function dailyLog(DailyLogRequest $request): JsonResponse
    {
        $store = $request->user()->storeManager?->store;
        abort_unless($store?->system_key === 'online-store', 403);
        $date = $request->validated('date');

        return $this->respond(
            fn (): array => $this->dailyStockLogService->forStore($store, $date),
            'Daily stock log retrieved successfully.',
            'Unable to retrieve daily stock log right now.',
        );
    }

    public function messages(Request $request): JsonResponse
    {
        $store = $request->user()->storeManager?->store;

        return $this->respond(fn (): array => [
            'messages' => $this->backofficeService->messages($request->query(), $store),
        ], 'Messages retrieved successfully.', 'Unable to retrieve messages right now.');
    }

    public function updateMessageStatus(Request $request, string $kind, int $message): JsonResponse
    {
        $store = $request->user()->storeManager?->store;

        return $this->respond(function () use ($request, $kind, $message, $store): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'max:255'],
                'reply' => ['nullable', 'string'],
            ]);

            return [
                'message_item' => $this->backofficeService->updateMessageStatus($kind, $message, $data, $store),
            ];
        }, 'Message updated successfully.', 'Unable to update message right now.');
    }

    public function settlements(Request $request): JsonResponse
    {
        return $this->respond(
            fn (): array => $this->branchSettlementService->onlineIndex($request->user()),
            'Branch settlements retrieved successfully.',
            'Unable to retrieve branch settlements right now.',
        );
    }

    public function notifications(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'notifications' => $this->backofficeService->onlineManagerNotifications($request->user()),
        ], 'Notifications retrieved successfully.', 'Unable to retrieve notifications right now.');
    }

    public function markNotificationRead(Request $request, int $notification): JsonResponse
    {
        return $this->respond(fn (): array => [
            'notification' => $this->backofficeService->markOnlineManagerNotificationRead($notification, $request->user()),
        ], 'Notification marked as read successfully.', 'Unable to update notification right now.');
    }

    public function markAllNotificationsRead(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $this->backofficeService->markAllOnlineManagerNotificationsRead($request->user());

            return [];
        }, 'All notifications marked as read successfully.', 'Unable to update notifications right now.');
    }

    public function sendSettlement(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'branch_store_id' => ['required', 'integer', 'min:1', 'exists:stores,id'],
                'amount' => ['required', 'numeric', 'min:0.01', 'decimal:0,2'],
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);
            $result = $this->branchSettlementService->send($request->user(), $data);

            return response()->json([
                'message' => 'Branch settlement sent successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to send branch settlement right now.', 'OnlineManagers.PortalController.sendSettlement', translateHttpExceptions: true);
    }

    public function profile(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'profile' => $this->backofficeService->profile($request->user()),
        ], 'Profile retrieved successfully.', 'Unable to retrieve profile right now.');
    }

    public function updateProfile(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'first_name' => ['sometimes', 'string', 'max:255'],
                'last_name' => ['sometimes', 'string', 'max:255'],
                'email' => ['sometimes', 'email', 'max:255', new UniqueEmail($request->user()->id)],
                'phone' => ['sometimes', 'nullable', 'string', 'max:255'],
                'address' => ['sometimes', 'nullable', 'string'],
            ]);

            return ['profile' => $this->backofficeService->updateProfile($request->user(), $data)];
        }, 'Profile updated successfully.', 'Unable to update profile right now.');
    }

    public function updatePassword(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'current_password' => ['required', 'string'],
                'password' => CustomerAccountRequest::NEW_PASSWORD,
            ]);
            $this->backofficeService->updatePassword($request->user(), $data['current_password'], $data['password']);
            if ($request->attributes->has('portal.scope')) {
                $request->attributes->set('portal.ended', true);
            }

            return [];
        }, 'Password updated successfully.', 'Unable to update password right now.');
    }

    public function returnRequests(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => $this->returnRequestService->managerIndex($request->query('q')), 'Return follow-ups retrieved successfully.', 'Unable to retrieve return follow-ups right now.');
    }

    public function closeReturnFollowup(Request $request, int $visitItem): JsonResponse
    {
        return $this->respond(function () use ($request, $visitItem): array {
            $data = $this->validateApiRequest($request, [
                'note' => ['nullable', 'string', 'max:1000'],
            ]);

            return $this->returnRequestService->closePromise($request->user(), $visitItem, $data['note'] ?? null);
        }, 'Return follow-up closed successfully.', 'Unable to close return follow-up right now.');
    }

    public function products(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'sources' => $this->onlineInventoryService->managerSources(),
            'products' => $this->onlineInventoryService->managerProducts(),
            'categories' => $this->backofficeService->productCategoryOptions(),
        ], 'Products retrieved successfully.', 'Unable to retrieve products right now.');
    }

    public function productRequests(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'requests' => $this->productRequestService->withoutWarehouseStock(
                $this->productRequestService->requests($request->query(), includeRestock: false),
            ),
        ], 'Product requests retrieved successfully.', 'Unable to retrieve product requests right now.');
    }

    public function myProductRequests(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'requests' => $this->productRequestService->requests($request->query(), includeRestock: true, requester: $request->user()),
        ], 'Your product requests retrieved successfully.', 'Unable to retrieve your product requests right now.');
    }

    public function storeRestockRequest(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'items' => ['required', 'array', 'min:1', 'max:100'],
                'items.*.product_id' => ['required', 'integer', 'distinct', 'exists:products,id'],
                'items.*.quantity' => ['sometimes', 'nullable', 'integer', 'min:1'],
            ]);
            $store = Store::query()->where('system_key', 'online-store')->firstOrFail();

            return [
                'request' => $this->productRequestService->submitRestock($request->user(), $store, $data['items']),
            ];
        }, 'Restock request submitted successfully.', 'Unable to submit restock request right now.', 201);
    }

    public function locationStock(?int $product = null): JsonResponse
    {
        return $this->respond(fn (): array => [
            'locations' => $this->onlineInventoryService->locationStock($product),
        ], 'Location stock retrieved successfully.', 'Unable to retrieve location stock right now.');
    }

    public function addProductRequestSceneToGallery(Request $request, int $productRequest): JsonResponse
    {
        return $this->respond(fn (): array => [
            'request' => $this->productRequestService->withoutWarehouseStock([
                $this->productRequestService->addMarketingSceneToGallery($request->user(), $productRequest),
            ])[0],
        ], 'Marketing scene added to the proposed gallery.', 'Unable to add the marketing scene right now.');
    }

    public function reviewProductRequest(Request $request, int $productRequest): JsonResponse
    {
        return $this->respond(function () use ($request, $productRequest): array {
            $data = $this->validateApiRequest($request, [
                'decision' => ['required', 'in:approve,edit,link,reject'],
                'linked_product_id' => ['nullable', 'required_if:decision,link', 'integer', 'exists:products,id'],
                'rejection_reason' => ['nullable', 'required_if:decision,reject', 'string', 'max:2000'],
                'name_en' => ['exclude_if:decision,reject', ...ProductNameTranslator::englishNameRules()],
                'details_en' => ['exclude_if:decision,reject', 'nullable', 'string', 'max:10000'],
                'max_quantity_per_order' => ['exclude_if:decision,reject', ...BackofficeService::orderLimitRules()],
                'name' => ['sometimes', 'string', 'max:255'],
                'details' => ['sometimes', 'nullable', 'string', 'max:10000'],
                'price' => ['sometimes', 'numeric', 'min:0'],
                'gallery' => ['nullable', 'string'],
                'images' => ['sometimes', 'array', 'max:5'],
                'images.*' => ['required', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
                'image' => ['prohibited'],
                'approve_scene' => ['sometimes', 'boolean'],
                'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
            ]);

            $images = $request->file('images', []);
            $images = is_array($images) ? $images : [];

            return [
                'request' => $this->productRequestService->withoutWarehouseStock([
                    $this->productRequestService->review($request->user(), $productRequest, $data, $data['gallery'] ?? null, $images),
                ])[0],
            ];
        }, 'Product request reviewed successfully.', 'Unable to review product request right now.');
    }

    public function directAddProductRequest(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'product_id' => ['nullable', 'integer', 'exists:products,id'],
                'quantity' => ['required', 'integer', 'min:1'],
                'name' => ['nullable', 'required_without:product_id', 'string', 'max:255'],
                'details' => ['nullable', 'required_without:product_id', 'string', 'max:10000'],
                'price' => ['nullable', 'required_without:product_id', 'numeric', 'min:0'],
                'name_en' => [...ProductNameTranslator::englishNameRules(), 'prohibits:product_id'],
                'details_en' => ['nullable', 'string', 'max:10000', 'prohibits:product_id'],
                'max_quantity_per_order' => [...BackofficeService::orderLimitRules(), 'prohibits:product_id'],
                // A new card's catalog-wide category from the staff list; inactive ones too (#325).
                'category_id' => ['nullable', 'integer', 'exists:categories,id', 'prohibits:product_id'],
                'qr_enabled' => ['nullable', 'boolean'],
            ] + ProductRequestService::directAddImageRules());
            $store = Store::query()->where('system_key', 'online-store')->firstOrFail();

            // ADR 0006: online responses never carry warehouse stock snapshots.
            return [
                'request' => $this->productRequestService->withoutWarehouseStock([
                    $this->productRequestService->directAdd($request->user(), $store, $data, $data['images'] ?? []),
                ])[0],
            ];
        }, 'Stock added successfully.', 'Unable to add stock right now.', 201);
    }

    public function updateSourceStatus(Request $request, int $store): JsonResponse
    {
        return $this->respond(function () use ($request, $store): array {
            $data = $this->validateApiRequest($request, [
                'enabled' => ['required', 'boolean'],
            ]);

            return [
                'source' => $this->onlineInventoryService->setSourceEnabled($store, (bool) $data['enabled']),
            ];
        }, 'Source status updated successfully.', 'Unable to update source status right now.');
    }

    public function updateSourceOrder(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'store_ids' => ['required', 'array', 'min:1'],
                'store_ids.*' => ['required', 'integer', 'distinct', 'exists:stores,id'],
            ]);

            return [
                'sources' => $this->onlineInventoryService->setSourceOrder($data['store_ids']),
            ];
        }, 'Source order updated successfully.', 'Unable to update source order right now.');
    }

    public function updateProduct(Request $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $this->validateApiRequest($request, [
                'name' => ['sometimes', 'string', 'max:255'],
                'details' => ['sometimes', 'nullable', 'string', 'max:10000'],
                'price' => ['sometimes', 'numeric', 'min:0'],
                'name_en' => ['sometimes', ...ProductNameTranslator::englishNameRules()],
                'details_en' => ['sometimes', 'nullable', 'string', 'max:10000'],
                'max_quantity_per_order' => BackofficeService::orderLimitRules($product),
                // The same picker as the add form (#325): an inactive category is allowed, null is «غير مصنف».
                'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
            ]);

            return ['product' => $this->backofficeService->updateCard($product, $data)];
        }, 'Product updated successfully.', 'Unable to update the product right now.');
    }

    public function updateProductOnlineVisibility(Request $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $this->validateApiRequest($request, [
                'visible' => ['required', 'boolean'],
            ]);

            return [
                'product' => $this->onlineInventoryService->setProductOnlineVisible($product, (bool) $data['visible']),
            ];
        }, 'Product online visibility updated successfully.', 'Unable to update product visibility right now.');
    }

    public function updateProductSource(Request $request, int $product, int $store): JsonResponse
    {
        return $this->respond(function () use ($request, $product, $store): array {
            $data = $this->validateApiRequest($request, [
                'visible' => ['required', 'boolean'],
            ]);

            return [
                'source' => $this->onlineInventoryService->setProductSourceVisible($product, $store, (bool) $data['visible']),
            ];
        }, 'Product source updated successfully.', 'Unable to update product source right now.');
    }

    public function orders(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'orders' => $this->orderFulfillmentService->onlineOrders(),
        ], 'Online orders retrieved successfully.', 'Unable to retrieve online orders right now.');
    }

    public function showOrder(int $order): JsonResponse
    {
        return $this->respond(fn (): array => [
            'order' => $this->orderFulfillmentService->onlineOrder($order),
        ], 'Online order retrieved successfully.', 'Unable to retrieve online order right now.');
    }

    public function receiveOrderAllocation(Request $request, int $order, int $allocation): JsonResponse
    {
        return $this->respond(fn (): array => [
            'allocation' => $this->orderFulfillmentService->receive($order, $allocation, $request->user()),
        ], 'Order allocation received successfully.', 'Unable to receive order allocation right now.');
    }

    public function replaceOrderAllocation(Request $request, int $order, int $allocation): JsonResponse
    {
        return $this->respond(function () use ($request, $order, $allocation): array {
            $data = $this->validateApiRequest($request, [
                'source_store_id' => ['required', 'integer', 'min:1'],
            ]);

            return [
                'allocation' => $this->orderFulfillmentService->replaceShortage($order, $allocation, (int) $data['source_store_id'], $request->user()),
            ];
        }, 'Order allocation replaced successfully.', 'Unable to replace order allocation right now.');
    }

    public function addOrderFulfillmentMessage(Request $request, int $order, int $allocation): JsonResponse
    {
        return $this->respond(function () use ($request, $order, $allocation): array {
            $data = $this->validateApiRequest($request, [
                'body' => ['required', 'string', 'max:2000'],
            ]);

            return [
                'message_item' => $this->orderFulfillmentService->onlineMessage($order, $allocation, $request->user(), $data['body']),
            ];
        }, 'Fulfillment message sent successfully.', 'Unable to send fulfillment message right now.');
    }

    public function cancelOrder(Request $request, int $order): JsonResponse
    {
        return $this->respond(fn (): array => [
            'order' => $this->orderFulfillmentService->cancelOrder($order, $request->user()),
        ], 'Order cancelled successfully.', 'Unable to cancel order right now.');
    }

    public function shipOrder(Request $request, int $order): JsonResponse
    {
        return $this->respond(function () use ($request, $order): array {
            $data = $this->validateApiRequest($request, [
                'agreed_shipping_price' => ['bail', 'required', 'numeric', 'decimal:0,2', 'gt:0', 'max:'.Shipping::MAX_AGREED_SHIPPING_PRICE],
            ]);

            return $this->orderFulfillmentService->shipOrder($order, $request->user(), (float) $data['agreed_shipping_price']);
        }, 'Order shipped successfully.', 'Unable to ship order right now.');
    }

    public function deliverOrder(Request $request, int $order): JsonResponse
    {
        return $this->respond(fn (): array => [
            'order' => $this->orderFulfillmentService->deliverOrder($order, $request->user()),
        ], 'Order delivered successfully.', 'Unable to record the delivery right now.',
            operation: 'OnlineManagers\\PortalController.deliverOrder', context: ['order_id' => $order, 'user_id' => $request->user()?->id]);
    }

    public function refuseOrder(Request $request, int $order): JsonResponse
    {
        return $this->respond(function () use ($request, $order): array {
            $data = $this->validateApiRequest($request, [
                'reason' => ['required', 'string', Rule::in(OrderRefusal::REASONS)],
                'note' => ['nullable', 'string', 'max:1000'],
                'destination_store_id' => ['required', 'integer'],
            ]);
            $this->orderRefusalService->refuse($order, $request->user(), $data);

            return ['order' => $this->orderFulfillmentService->onlineOrder($order)];
        }, 'Order refusal recorded successfully.', 'Unable to record the refusal right now.',
            operation: 'OnlineManagers\\PortalController.refuseOrder', context: ['order_id' => $order, 'user_id' => $request->user()?->id]);
    }

    /** Every refused parcel (#302); only those sent back to the online store can be received here. */
    public function refusedParcels(Request $request, RefusedParcelService $parcels): JsonResponse
    {
        return $this->respond(fn (): array => [
            'parcels' => $parcels->parcels($this->onlineStore(), onlyOwn: false),
        ], 'Refused parcels retrieved successfully.', 'Unable to retrieve refused parcels right now.',
            operation: 'OnlineManagers\\PortalController.refusedParcels', context: ['user_id' => $request->user()?->id]);
    }

    public function receiveRefusedParcel(ReceiveRefusedParcelRequest $request, RefusedParcelService $parcels, int $refusal): JsonResponse
    {
        return $this->respond(function () use ($request, $parcels, $refusal): array {
            $data = $request->validated();

            return ['parcel' => $parcels->receive($this->onlineStore(), $request->user(), $refusal, $data['units'], (string) $data['courier_paid'])];
        }, 'Refused parcel received successfully.', 'Unable to receive the refused parcel right now.',
            operation: 'OnlineManagers\\PortalController.receiveRefusedParcel', context: ['refusal_id' => $refusal, 'user_id' => $request->user()?->id]);
    }

    private function onlineStore(): Store
    {
        return Store::query()->where('system_key', 'online-store')->firstOrFail();
    }

    /**
     * An action that names its $operation logs under it with the safe ids in $context, and a
     * missing record it looks up answers 404 instead of a logged 500.
     *
     * @param  array<string, int|string|null>  $context
     */
    private function respond(callable $callback, string $message, string $errorMessage, int $status = 200, ?string $operation = null, array $context = []): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($callback, $message, $status): JsonResponse {
            return response()->json([
                'message' => $message,
                'data' => $callback(),
            ], $status);
        }, $errorMessage, $operation ?? $errorMessage, translateHttpExceptions: true, translateModelNotFound: $operation !== null, context: $context);
    }
}
