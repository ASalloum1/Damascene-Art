<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\UpdatePasswordRequest;
use App\Http\Requests\DailyLogRequest;
use App\Http\Requests\Notifications\ListNotificationsRequest;
use App\Http\Requests\ProductRequests\ListProductRequestsRequest;
use App\Http\Requests\ReceiveRefusedParcelRequest;
use App\Http\Requests\Settlements\ReceiveSettlementRequest;
use App\Http\Requests\Staff\UpdateProfileRequest;
use App\Http\Requests\StoreManagers\BranchRequest;
use App\Http\Requests\StoreManagers\ClassifyDamagedStockRequest;
use App\Http\Requests\StoreManagers\ConfirmReturnRequest;
use App\Http\Requests\StoreManagers\CreateReturnDraftRequest;
use App\Http\Requests\StoreManagers\GenerateRequestSceneRequest;
use App\Http\Requests\StoreManagers\LookupReturnOrderRequest;
use App\Http\Requests\StoreManagers\OrderStatusRequest;
use App\Http\Requests\StoreManagers\ReceiveRepairRequest;
use App\Http\Requests\StoreManagers\ReportShortageRequest;
use App\Http\Requests\StoreManagers\SearchPosProductsRequest;
use App\Http\Requests\StoreManagers\SendOrderFulfillmentMessageRequest;
use App\Http\Requests\StoreManagers\SubmitProductRequest;
use App\Http\Requests\StoreManagers\UpdateReturnDraftRequest;
use App\Models\Store;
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

    public function posProducts(SearchPosProductsRequest $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $request->validated();

            return $this->pointOfSaleService->searchProducts($store, isset($data['search']) ? trim($data['search']) : null, (int) ($data['page'] ?? 1));
        }, 'POS products retrieved successfully.', 'Unable to retrieve POS products right now.');
    }

    public function createReturnVisit(CreateReturnDraftRequest $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'visit' => $this->customerReturnService->createDraft($store, $request->user(), $request->validated()),
        ], 'Return draft created successfully.', 'Unable to create return draft right now.', 201);
    }

    public function returnVisits(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->customerReturnService->drafts($store), 'Return drafts retrieved successfully.', 'Unable to retrieve return drafts right now.');
    }

    public function lookupReturnOrder(LookupReturnOrderRequest $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'order' => $this->customerReturnService->lookupOrder($request->validated('order_number'), $store),
        ], 'Return order retrieved successfully.', 'Unable to retrieve return order right now.');
    }

    public function confirmReturnVisit(ConfirmReturnRequest $request, int $visit): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'visit' => $this->customerReturnService->confirmVisit($store, $request->user(), $visit, $request->validated()),
        ], 'Return confirmed successfully.', 'Unable to confirm return right now.');
    }

    public function updateReturnVisit(UpdateReturnDraftRequest $request, int $visit): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => ['visit' => $this->customerReturnService->updateDraft($store, $visit, $request->validated())], 'Return draft updated successfully.', 'Unable to update return draft right now.');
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

    public function receiveSettlement(ReceiveSettlementRequest $request, int $settlement): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $settlement): JsonResponse {
            $result = $this->branchSettlementService->receive($request->user(), $settlement, $request->validated());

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

    public function classifyDamagedInventory(ClassifyDamagedStockRequest $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->damagedInventoryService->classifyInStoreDamage(
            $store,
            $request->user(),
            (int) $request->validated('product_id'),
            (int) $request->validated('quantity'),
            $request->validated('reason'),
            $request->validated('note'),
        ), 'Damaged stock recorded successfully.', 'Unable to record damaged stock right now.', 201);
    }

    public function receiveDamagedInventoryRepair(ReceiveRepairRequest $request, int $unit): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->damagedInventoryService->receiveRepair($store, $request->user(), $unit, $request->validated('note')), 'Repaired item received into branch stock successfully.', 'Unable to receive repaired item right now.');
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

    public function storeProductRequest(SubmitProductRequest $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $request->validated();
            if ($data['type'] === 'restock') {
                return [
                    'request' => $this->productRequestService->submitRestock($request->user(), $store, $data['items']),
                ];
            }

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

    public function generateProductRequestScene(GenerateRequestSceneRequest $request, int $productRequest): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'request' => $this->productRequestService->generateRequestScene(
                $request->user(),
                $productRequest,
                $request->validated('theme_id'),
                $store,
            ),
        ], 'Marketing scene attached to product request.', 'Unable to generate a scene for this request.');
    }

    public function productRequests(ListProductRequestsRequest $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->productRequestService->requests($request->validated(), $store), 'Product requests retrieved successfully.', 'Unable to retrieve product requests right now.');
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

    public function undoOrderFulfillmentHandoff(Request $request, int $allocation): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'task' => $this->orderFulfillmentService->undoHandoff($store, $allocation, $request->user()),
        ], 'Fulfillment handoff taken back successfully.', 'Unable to take the fulfillment handoff back right now.');
    }

    public function reportOrderFulfillmentShortage(ReportShortageRequest $request, int $allocation): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'task' => $this->orderFulfillmentService->reportShortage($store, $allocation, $request->user(), $request->validated('note')),
        ], 'Fulfillment shortage reported successfully.', 'Unable to report fulfillment shortage right now.');
    }

    public function addOrderFulfillmentMessage(SendOrderFulfillmentMessageRequest $request, int $allocation): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'message_item' => $this->orderFulfillmentService->sourceMessage($store, $allocation, $request->user(), $request->validated('body')),
        ], 'Fulfillment message sent successfully.', 'Unable to send fulfillment message right now.', 201);
    }

    public function showOrder(Request $request, int $order): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'order' => $this->backofficeService->showOrder($order, $store),
        ], 'Order retrieved successfully.', 'Unable to retrieve order right now.');
    }

    public function updateOrderStatus(OrderStatusRequest $request, int $order): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'order' => $this->backofficeService->updateOrderStatus($order, $request->validated('status'), $store),
        ], 'Order status updated successfully.', 'Unable to update order status right now.');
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

    public function notifications(ListNotificationsRequest $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->backofficeService->notifications($store, $request->user(), $request->validated()), 'Notifications retrieved successfully.', 'Unable to retrieve notifications right now.');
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

    public function updateProfile(UpdateProfileRequest $request): JsonResponse
    {
        return $this->respond($request, fn (): array => [
            'profile' => $this->backofficeService->updateProfile($request->user(), $request->validated()),
        ], 'Profile updated successfully.', 'Unable to update profile right now.', 200, false);
    }

    public function updatePassword(UpdatePasswordRequest $request): JsonResponse
    {
        return $this->respond($request, function () use ($request): array {
            $this->backofficeService->updatePassword($request->user(), $request->validated('current_password'), $request->validated('password'));
            $request->endPortalSession();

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
        // An action that names its $operation logs under it with the safe ids in $context.
        return $this->handleRequestFailure(function () use ($request, $callback, $message, $status, $needsStore): JsonResponse {
            $store = $needsStore ? $this->resolveStore($request) : null;

            return response()->json([
                'message' => $message,
                'data' => $needsStore ? $callback($store) : $callback(),
            ], $status);
        }, $errorMessage, $operation ?? $errorMessage, translateHttpExceptions: true, translateModelNotFound: true, context: $context);
    }

    private function resolveStore(Request $request): Store
    {
        $store = $request->user()->storeManager?->store;

        if (! $store) {
            throw new HttpException(403, BranchRequest::NO_STORE);
        }

        return $store;
    }
}
