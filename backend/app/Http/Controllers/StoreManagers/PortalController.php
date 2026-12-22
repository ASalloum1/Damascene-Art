<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Http\Requests\DailyLogRequest;
use App\Http\Requests\ReceiveRefusedParcelRequest;
use App\Models\Store;
use App\Rules\UniqueEmail;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\DailyStockLogService;
use App\Services\backoffice\DashboardService;
use App\Services\backoffice\PointOfSaleService;
use App\Services\backoffice\ProductRequestService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\RefusedParcelService;
use App\Services\returns\CustomerReturnService;
use App\Services\returns\DamagedInventoryService;
use App\Services\treasury\BranchSettlementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

class PortalController extends Controller
{
    use ValidatesApiRequests;

    private const REFUND_AMOUNT = ['nullable', 'regex:/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/D'];

    public function __construct(
        private readonly BackofficeService $backofficeService,
        private readonly DailyStockLogService $dailyStockLogService,
        private readonly DashboardService $dashboardService,
        private readonly PointOfSaleService $pointOfSaleService,
        private readonly ProductRequestService $productRequestService,
        private readonly OnlineOrderFulfillmentService $orderFulfillmentService,
        private readonly CustomerReturnService $customerReturnService,
        private readonly DamagedInventoryService $damagedInventoryService,
        private readonly BranchSettlementService $branchSettlementService,
    ) {}

    public function dashboard(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->dashboardService->forBranch($store, $request->user()), 'Dashboard retrieved successfully.', 'Unable to retrieve dashboard right now.');
    }

    public function dailyLog(DailyLogRequest $request): JsonResponse
    {
        abort_unless($request->user()->storeManager?->store?->kind === 'physical', 403);
        $date = $request->validated('date');

        return $this->respond(
            $request,
            fn (Store $store): array => $this->dailyStockLogService->forStore($store, $date),
            'Daily stock log retrieved successfully.',
            'Unable to retrieve daily stock log right now.',
        );
    }

    public function products(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'products' => $this->backofficeService->products($request->query(), $store),
            'categories' => $this->backofficeService->productCategoryOptions(),
        ], 'Products retrieved successfully.', 'Unable to retrieve products right now.');
    }

    public function posProducts(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $this->validateApiRequest($request, [
                'search' => ['sometimes', 'required', 'string', 'max:100'],
            ]);

            return [
                'products' => $this->pointOfSaleService->searchProducts($store, isset($data['search']) ? trim($data['search']) : null),
            ];
        }, 'POS products retrieved successfully.', 'Unable to retrieve POS products right now.');
    }

    public function createReturnVisit(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $this->validateApiRequest($request, [
                'order_number' => ['required', 'string', 'max:255'],
                'return_request_id' => ['nullable', 'integer', 'min:1'],
                'items' => ['required', 'array', 'min:1', 'max:100'],
                'items.*.product_cart_id' => ['required', 'integer', 'min:1'],
                'items.*.unit_ordinal' => ['required', 'integer', 'min:1'],
                'items.*.decision' => ['required', 'in:accepted_sellable,accepted_damaged,rejected,promised'],
                'items.*.refund_amount' => self::REFUND_AMOUNT,
                'items.*.reason' => ['required', 'in:customer_preference,store_error,arrival_damage,customer_damage,other'],
                'items.*.note' => ['nullable', 'string', 'max:1000'],
                'items.*.fulfills_visit_item_id' => ['nullable', 'integer', 'min:1'],
                'items.*.return_request_item_id' => ['nullable', 'integer', 'min:1'],
            ]);

            return [
                'visit' => $this->customerReturnService->createDraft($store, $request->user(), $data),
            ];
        }, 'Return draft created successfully.', 'Unable to create return draft right now.', 201);
    }

    public function returnVisits(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->customerReturnService->drafts($store), 'Return drafts retrieved successfully.', 'Unable to retrieve return drafts right now.');
    }

    public function lookupReturnOrder(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $this->validateApiRequest($request, [
                'order_number' => ['required', 'string', 'max:255'],
            ]);

            return [
                'order' => $this->customerReturnService->lookupOrder($data['order_number'], $store),
            ];
        }, 'Return order retrieved successfully.', 'Unable to retrieve return order right now.');
    }

    public function confirmReturnVisit(Request $request, int $visit): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $visit): array {
            $data = $this->validateApiRequest($request, [
                'actual_paid' => self::REFUND_AMOUNT,
                'preview_fingerprint' => ['sometimes', 'string', 'size:64'],
                'items' => ['prohibited'],
            ]);

            return [
                'visit' => $this->customerReturnService->confirmVisit($store, $request->user(), $visit, $data),
            ];
        }, 'Return confirmed successfully.', 'Unable to confirm return right now.');
    }

    public function updateReturnVisit(Request $request, int $visit): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $visit): array {
            $data = $this->validateApiRequest($request, [
                'preview_fingerprint' => ['required', 'string', 'size:64'],
                'items' => ['required', 'array', 'min:1', 'max:100'],
                'items.*.product_cart_id' => ['required', 'integer', 'min:1'],
                'items.*.unit_ordinal' => ['required', 'integer', 'min:1'],
                'items.*.decision' => ['required', 'in:accepted_sellable,accepted_damaged,rejected,promised'],
                'items.*.refund_amount' => self::REFUND_AMOUNT,
                'items.*.reason' => ['required', 'in:customer_preference,store_error,arrival_damage,customer_damage,other'],
                'items.*.note' => ['nullable', 'string', 'max:1000'],
                'items.*.fulfills_visit_item_id' => ['nullable', 'integer', 'min:1'],
                'items.*.return_request_item_id' => ['nullable', 'integer', 'min:1'],
            ]);

            return ['visit' => $this->customerReturnService->updateDraft($store, $visit, $data)];
        }, 'Return draft updated successfully.', 'Unable to update return draft right now.');
    }

    public function deleteReturnVisit(Request $request, int $visit): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'visit_id' => $this->customerReturnService->deleteDraft($store, $visit),
        ], 'Return draft deleted successfully.', 'Unable to delete return draft right now.');
    }

    public function settlements(Request $request): JsonResponse
    {
        return $this->respond($request, fn (): array => $this->branchSettlementService->branchIndex($request->user()), 'Settlements retrieved successfully.', 'Unable to retrieve settlements right now.', needsStore: false);
    }

    public function receiveSettlement(Request $request, int $settlement): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $settlement): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'amount' => ['required', 'numeric', 'min:0', 'decimal:0,2'],
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);
            $result = $this->branchSettlementService->receive($request->user(), $settlement, $data);

            return response()->json([
                'message' => 'Settlement receipt recorded successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to record the settlement receipt right now.', 'Unable to record the settlement receipt right now.', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function damagedInventory(): JsonResponse
    {
        return $this->respond(request(), fn (): array => $this->damagedInventoryService->index(), 'Damaged inventory retrieved successfully.', 'Unable to retrieve damaged inventory right now.');
    }

    public function classifyDamagedInventory(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $this->validateApiRequest($request, [
                'product_id' => ['required', 'integer', 'exists:products,id'],
                'quantity' => ['required', 'integer', 'min:1', 'max:100'],
                'reason' => ['required', 'in:in_store_damage,handling_damage,other'],
                'note' => ['nullable', 'string', 'max:1000'],
            ]);

            return $this->damagedInventoryService->classifyInStoreDamage(
                $store,
                $request->user(),
                (int) $data['product_id'],
                (int) $data['quantity'],
                $data['reason'],
                $data['note'] ?? null,
            );
        }, 'Damaged stock recorded successfully.', 'Unable to record damaged stock right now.', 201);
    }

    public function receiveDamagedInventoryRepair(Request $request, int $unit): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $unit): array {
            $data = $this->validateApiRequest($request, [
                'note' => ['nullable', 'string', 'max:1000'],
            ]);

            return $this->damagedInventoryService->receiveRepair($store, $request->user(), $unit, $data['note'] ?? null);
        }, 'Repaired item received into branch stock successfully.', 'Unable to receive repaired item right now.');
    }

    /** Refused parcels the online manager sent back to this branch (#302). */
    public function refusedParcels(Request $request, RefusedParcelService $parcels): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'parcels' => $parcels->parcels($store, onlyOwn: true),
        ], 'Refused parcels retrieved successfully.', 'Unable to retrieve refused parcels right now.',
            operation: 'StoreManagers\\PortalController.refusedParcels', context: ['user_id' => $request->user()?->id]);
    }

    public function receiveRefusedParcel(ReceiveRefusedParcelRequest $request, RefusedParcelService $parcels, int $refusal): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $parcels, $refusal): array {
            $data = $request->validated();

            return ['parcel' => $parcels->receive($store, $request->user(), $refusal, $data['units'], (string) $data['courier_paid'])];
        }, 'Refused parcel received successfully.', 'Unable to receive the refused parcel right now.',
            operation: 'StoreManagers\\PortalController.receiveRefusedParcel', context: ['refusal_id' => $refusal, 'user_id' => $request->user()?->id]);
    }

    public function storeProductRequest(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $type = $this->validateApiRequest($request, [
                'type' => ['required', 'in:addition,modification,restock'],
            ])['type'];

            if ($type === 'restock') {
                $data = $this->validateApiRequest($request, [
                    'items' => ['required', 'array', 'min:1', 'max:100'],
                    'items.*.product_id' => ['required', 'integer', 'distinct', 'exists:products,id'],
                    'items.*.quantity' => ['sometimes', 'nullable', 'integer', 'min:1'],
                ]);

                return [
                    'request' => $this->productRequestService->submitRestock($request->user(), $store, $data['items']),
                ];
            }

            $data = $this->validateApiRequest($request, [
                'type' => ['required', 'in:addition,modification'],
                'product_id' => ['nullable', 'integer', 'exists:products,id'],
                'quantity' => ['nullable', 'integer', 'min:1'],
                'name' => ['nullable', 'required_without:product_id', 'string', 'max:255'],
                'details' => ['nullable', 'required_without:product_id', 'string', 'max:10000'],
                'price' => ['nullable', 'required_without:product_id', 'numeric', 'min:0'],
                'gallery' => ['nullable', 'string'],
                'scene_draft_id' => ['nullable', 'uuid'],
                'images' => ['sometimes', 'array', 'max:5'],
                'images.*' => ['required', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
                'image' => ['prohibited'],
                'qr_enabled' => ['sometimes', 'boolean'],
                'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
            ]);

            if ($data['type'] === 'modification' && ! isset($data['product_id'])) {
                abort(422, 'A product is required for a card change request.');
            }

            if ($data['type'] === 'addition' && empty($data['quantity'])) {
                abort(422, 'A positive quantity is required for an intake request.');
            }

            $images = $request->file('images', []);
            if (! is_array($images)) {
                $images = [];
            }

            return [
                'request' => $this->productRequestService->submit($request->user(), $store, $data, $data['gallery'] ?? null, $images),
            ];
        }, 'Product request submitted successfully.', 'Unable to submit product request right now.', 201);
    }

    public function addProductRequestSceneToGallery(Request $request, int $productRequest): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'request' => $this->productRequestService->addMarketingSceneToGallery($request->user(), $productRequest, $store),
        ], 'Marketing scene added to the proposed gallery.', 'Unable to add the marketing scene right now.');
    }

    public function generateProductRequestScene(Request $request, int $productRequest): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $productRequest): array {
            $data = $this->validateApiRequest($request, [
                'theme_id' => ['required', 'string', 'max:100'],
            ]);

            return [
                'request' => $this->productRequestService->generateRequestScene(
                    $request->user(),
                    $productRequest,
                    $data['theme_id'],
                    $store,
                ),
            ];
        }, 'Marketing scene attached to product request.', 'Unable to generate a scene for this request.');
    }

    public function productRequests(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'requests' => $this->productRequestService->requests($request->query(), $store),
        ], 'Product requests retrieved successfully.', 'Unable to retrieve product requests right now.');
    }

    public function showProduct(Request $request, int $product): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'product' => $this->backofficeService->showProduct($product, $store),
        ], 'Product retrieved successfully.', 'Unable to retrieve product right now.');
    }

    public function orders(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'orders' => $this->backofficeService->orders($request->query(), $store),
        ], 'Orders retrieved successfully.', 'Unable to retrieve orders right now.');
    }

    public function orderFulfillmentTasks(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'tasks' => $this->orderFulfillmentService->sourceTasks($store),
        ], 'Fulfillment tasks retrieved successfully.', 'Unable to retrieve fulfillment tasks right now.');
    }

    public function handoffOrderFulfillmentTask(Request $request, int $allocation): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'task' => $this->orderFulfillmentService->handoff($store, $allocation, $request->user()),
        ], 'Fulfillment handoff recorded successfully.', 'Unable to record fulfillment handoff right now.');
    }

    public function reportOrderFulfillmentShortage(Request $request, int $allocation): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $allocation): array {
            $data = $this->validateApiRequest($request, [
                'note' => ['nullable', 'string', 'max:1000'],
            ]);

            return [
                'task' => $this->orderFulfillmentService->reportShortage($store, $allocation, $request->user(), $data['note'] ?? null),
            ];
        }, 'Fulfillment shortage reported successfully.', 'Unable to report fulfillment shortage right now.');
    }

    public function addOrderFulfillmentMessage(Request $request, int $allocation): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $allocation): array {
            $data = $this->validateApiRequest($request, [
                'body' => ['required', 'string', 'max:2000'],
            ]);

            return [
                'message_item' => $this->orderFulfillmentService->sourceMessage($store, $allocation, $request->user(), $data['body']),
            ];
        }, 'Fulfillment message sent successfully.', 'Unable to send fulfillment message right now.', 201);
    }

    public function showOrder(Request $request, int $order): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'order' => $this->backofficeService->showOrder($order, $store),
        ], 'Order retrieved successfully.', 'Unable to retrieve order right now.');
    }

    public function updateOrderStatus(Request $request, int $order): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $order): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'max:255'],
            ]);

            return [
                'order' => $this->backofficeService->updateOrderStatus($order, $data['status'], $store),
            ];
        }, 'Order status updated successfully.', 'Unable to update order status right now.');
    }

    public function reviews(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'reviews' => $this->backofficeService->reviews($request->query(), $store),
        ], 'Reviews retrieved successfully.', 'Unable to retrieve reviews right now.');
    }

    public function updateReviewStatus(Request $request, string $source, int $review): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $source, $review): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'max:255'],
            ]);

            return [
                'review' => $this->backofficeService->updateReviewStatus($source, $review, $data, $store),
            ];
        }, 'Review updated successfully.', 'Unable to update review right now.');
    }

    public function messages(Request $request): JsonResponse
    {
        return response()->json([
            'message' => 'Branch managers do not have access to customer support messages.',
        ], 403);
    }

    public function updateMessageStatus(Request $request, string $kind, int $message): JsonResponse
    {
        return response()->json([
            'message' => 'Branch managers do not have access to customer support messages.',
        ], 403);
    }

    public function notifications(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'notifications' => $this->backofficeService->notifications($store, $request->user()),
        ], 'Notifications retrieved successfully.', 'Unable to retrieve notifications right now.');
    }

    public function markNotificationRead(Request $request, int $notification): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'notification' => $this->backofficeService->markNotificationRead($notification, $store, $request->user()),
        ], 'Notification marked as read successfully.', 'Unable to update notification right now.');
    }

    public function markAllNotificationsRead(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $this->backofficeService->markAllNotificationsRead($store, $request->user());

            return [];
        }, 'All notifications marked as read successfully.', 'Unable to update notifications right now.');
    }

    public function profile(Request $request): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'profile' => $this->backofficeService->profile($request->user()),
        ], 'Profile retrieved successfully.', 'Unable to retrieve profile right now.', 200, false);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        return $this->respond($request, function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'first_name' => ['sometimes', 'string', 'max:255'],
                'last_name' => ['sometimes', 'string', 'max:255'],
                'email' => ['sometimes', 'email', 'max:255', new UniqueEmail($request->user()->id)],
                'phone' => ['sometimes', 'nullable', 'string', 'max:255'],
                'address' => ['sometimes', 'nullable', 'string'],
            ]);

            return [
                'profile' => $this->backofficeService->updateProfile($request->user(), $data),
            ];
        }, 'Profile updated successfully.', 'Unable to update profile right now.', 200, false);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        return $this->respond($request, function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'current_password' => ['required', 'string'],
                'password' => CustomerAccountRequest::NEW_PASSWORD,
            ]);

            $this->backofficeService->updatePassword($request->user(), $data['current_password'], $data['password']);
            if ($request->attributes->has('portal.scope')) {
                $request->attributes->set('portal.ended', true);
            }

            return [];
        }, 'Password updated successfully.', 'Unable to update password right now.', 200, false);
    }

    private function respond(
        Request $request,
        callable $callback,
        string $message,
        string $errorMessage,
        int $status = 200,
        bool $needsStore = true,
        ?string $operation = null,
        array $context = [],
    ): JsonResponse {
        // An action that names its $operation logs under it with the safe ids in $context, and a
        // missing record it looks up answers 404 instead of a logged 500.
        return $this->handleRequestFailure(function () use ($request, $callback, $message, $status, $needsStore): JsonResponse {
            $store = $needsStore ? $this->resolveStore($request) : null;

            return response()->json([
                'message' => $message,
                'data' => $needsStore ? $callback($store) : $callback(),
            ], $status);
        }, $errorMessage, $operation ?? $errorMessage, translateHttpExceptions: true, translateModelNotFound: $operation !== null, context: $context);
    }

    private function resolveStore(Request $request): Store
    {
        $store = $request->user()->storeManager?->store;

        if (! $store) {
            throw new HttpException(403, 'This store manager is not assigned to a store.');
        }

        return $store;
    }
}
