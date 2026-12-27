<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Concerns\ManagesCoupons;
use App\Http\Controllers\Concerns\ManagesReviews;
use App\Http\Controllers\Controller;
use App\Http\Requests\admins\ActiveStatusRequest;
use App\Http\Requests\admins\AddStockRequest;
use App\Http\Requests\admins\AllocateRestockLineRequest;
use App\Http\Requests\admins\CreateProductRequest;
use App\Http\Requests\admins\CreateStoreRequest;
use App\Http\Requests\admins\CreateUserRequest;
use App\Http\Requests\admins\ReleaseShortfallRequest;
use App\Http\Requests\admins\ResetUserPasswordRequest;
use App\Http\Requests\admins\RestockComparisonRequest;
use App\Http\Requests\admins\UpdateProductRequest;
use App\Http\Requests\admins\UpdateProductStatusRequest;
use App\Http\Requests\admins\UpdateRestockLineRequest;
use App\Http\Requests\admins\UpdateStoreRequest;
use App\Http\Requests\admins\UpdateUserRequest;
use App\Http\Requests\admins\UpdateWarehouseAllowanceRequest;
use App\Http\Requests\admins\UpdateWarehouseAllowancesRequest;
use App\Http\Requests\Auth\UpdatePasswordRequest;
use App\Http\Requests\DailyLogRequest;
use App\Http\Requests\Messaging\MessageStatusRequest;
use App\Http\Requests\Notifications\ListNotificationsRequest;
use App\Http\Requests\Online\OnlineVisibilityRequest;
use App\Http\Requests\Online\SourceOrderRequest;
use App\Http\Requests\Online\SourceStatusRequest;
use App\Http\Requests\Orders\OrderStatusRequest;
use App\Http\Requests\Orders\ReportShortageRequest;
use App\Http\Requests\Orders\SendOrderFulfillmentMessageRequest;
use App\Http\Requests\ProductRequests\ListProductRequestsRequest;
use App\Http\Requests\ProductRequests\ReviewProductRequest;
use App\Http\Requests\Settlements\ReceiveSettlementRequest;
use App\Http\Requests\Staff\UpdateProfileRequest;
use App\Models\Store;
use App\Services\backoffice\AccountDisableImpact;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\DailyStockLogService;
use App\Services\backoffice\DashboardService;
use App\Services\backoffice\ProductRequestService;
use App\Services\backoffice\RestockReviewService;
use App\Services\online\OnlineInventoryService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\treasury\BranchSettlementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PortalController extends Controller
{
    use ManagesCoupons;
    use ManagesReviews;

    public function __construct(
        private readonly BackofficeService $backofficeService,
        private readonly DailyStockLogService $dailyStockLogService,
        private readonly DashboardService $dashboardService,
        private readonly OnlineInventoryService $onlineInventoryService,
        private readonly ProductRequestService $productRequestService,
        private readonly OnlineOrderFulfillmentService $orderFulfillmentService,
        private readonly BranchSettlementService $branchSettlementService,
        private readonly RestockReviewService $restockReviewService,
    ) {}

    public function dashboard(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => $this->dashboardService->forAdmin($request->user()), 'Dashboard retrieved successfully.', 'Unable to retrieve dashboard right now.');
    }

    public function dailyLog(DailyLogRequest $request): JsonResponse
    {
        $resolvedStoreId = $request->has('store_id') ? $request->integer('store_id') : null;
        $date = $request->validated('date');

        return $this->respond(
            fn (): array => $this->dailyStockLogService->forAdmin($resolvedStoreId, $date),
            'Daily stock log retrieved successfully.',
            'Unable to retrieve daily stock log right now.',
        );
    }

    public function analytics(): JsonResponse
    {
        return $this->respond(fn (): array => $this->backofficeService->analytics(), 'Analytics retrieved successfully.', 'Unable to retrieve analytics right now.');
    }

    public function financials(): JsonResponse
    {
        return $this->respond(fn (): array => $this->backofficeService->financials(), 'Financial data retrieved successfully.', 'Unable to retrieve financial data right now.');
    }

    public function branchSettlements(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => $this->branchSettlementService->adminIndex($request->user()), 'Branch settlements retrieved successfully.', 'Unable to retrieve branch settlements right now.');
    }

    public function receiveBranchSettlement(ReceiveSettlementRequest $request, int $settlement): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $settlement): JsonResponse {
            $result = $this->branchSettlementService->receive($request->user(), $settlement, $request->validated());

            return response()->json([
                'message' => 'Settlement receipt recorded successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to record the settlement receipt right now.', 'Unable to record the settlement receipt right now.', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function releaseBranchSettlementShortfall(ReleaseShortfallRequest $request, int $settlement): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $settlement): JsonResponse {
            $result = $this->branchSettlementService->releaseShortfall($request->user(), $settlement, $request->validated());

            return response()->json([
                'message' => 'Settlement shortfall released successfully.',
                'data' => $result,
            ], $result['replayed'] ? 200 : 201);
        }, 'Unable to release the settlement shortfall right now.', 'Unable to release the settlement shortfall right now.', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function users(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'users' => $this->backofficeService->users($request->query()),
        ], 'Users retrieved successfully.', 'Unable to retrieve users right now.');
    }

    public function storeUser(CreateUserRequest $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'user' => $this->backofficeService->createUser($request->validated()),
        ], 'User created successfully.', 'Unable to create user right now.', 201);
    }

    public function showUser(int $user): JsonResponse
    {
        return $this->respond(fn (): array => [
            'user' => $this->backofficeService->showUser($user),
        ], 'User retrieved successfully.', 'Unable to retrieve user right now.');
    }

    public function userDisableImpact(AccountDisableImpact $impact, int $user): JsonResponse
    {
        return $this->respond(fn (): array => [
            'impact' => $impact->of($user),
        ], 'Impact retrieved successfully.', 'Unable to retrieve the impact right now.');
    }

    public function updateUser(UpdateUserRequest $request, int $user): JsonResponse
    {
        return $this->respond(function () use ($request, $user): array {
            if ($request->validated('status') === 'disabled' || $request->validated('role', 'admin') !== 'admin') {
                $this->refuseOwnAccount($request, $user);
            }

            return ['user' => $this->backofficeService->updateUser($user, $request->validated())];
        }, 'User updated successfully.', 'Unable to update user right now.');
    }

    public function updateUserStatus(ActiveStatusRequest $request, int $user): JsonResponse
    {
        return $this->respond(function () use ($request, $user): array {
            if ($request->validated('status') === 'disabled') {
                $this->refuseOwnAccount($request, $user);
            }

            return ['user' => $this->backofficeService->updateUserStatus($user, $request->validated('status'))];
        }, 'User status updated successfully.', 'Unable to update user status right now.');
    }

    public function resetUserPassword(ResetUserPasswordRequest $request, int $user): JsonResponse
    {
        return $this->respond(function () use ($request, $user): array {
            $this->refuseOwnAccount($request, $user);
            $this->backofficeService->resetUserPassword($user, $request->validated('password'));

            return [];
        }, 'User password reset successfully.', 'Unable to reset user password right now.');
    }

    public function stores(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'stores' => $this->backofficeService->stores(),
        ], 'Stores retrieved successfully.', 'Unable to retrieve stores right now.');
    }

    public function storeStore(CreateStoreRequest $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'store' => $this->backofficeService->createStore($request->validated()),
        ], 'Store created successfully.', 'Unable to create store right now.', 201);
    }

    public function showStore(int $store): JsonResponse
    {
        return $this->respond(fn (): array => [
            'store' => $this->backofficeService->showStore($store),
        ], 'Store retrieved successfully.', 'Unable to retrieve store right now.');
    }

    public function updateStore(UpdateStoreRequest $request, int $store): JsonResponse
    {
        return $this->respond(fn (): array => [
            'store' => $this->backofficeService->updateStore($store, $request->validated()),
        ], 'Store updated successfully.', 'Unable to update store right now.');
    }

    public function updateStoreStatus(ActiveStatusRequest $request, int $store): JsonResponse
    {
        return $this->respond(fn (): array => [
            'store' => $this->backofficeService->updateStoreStatus($store, $request->validated('status')),
        ], 'Store status updated successfully.', 'Unable to update store status right now.');
    }

    public function warehouseAllowances(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'products' => $this->onlineInventoryService->warehouseAllowances(),
        ], 'Warehouse allowances retrieved successfully.', 'Unable to retrieve warehouse allowances right now.');
    }

    public function updateWarehouseAllowance(UpdateWarehouseAllowanceRequest $request, int $product): JsonResponse
    {
        return $this->respond(fn (): array => [
            'allowance' => $this->onlineInventoryService->setWarehouseAllowance($product, (int) $request->validated('quantity')),
        ], 'Warehouse allowance updated successfully.', 'Unable to update warehouse allowance right now.');
    }

    public function updateWarehouseAllowances(UpdateWarehouseAllowancesRequest $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'results' => $this->onlineInventoryService->setWarehouseAllowances($request->validated('grants')),
        ], 'Warehouse allowances processed.', 'Unable to update warehouse allowances right now.');
    }

    public function products(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'products' => $this->backofficeService->products($request->query()),
        ], 'Products retrieved successfully.', 'Unable to retrieve products right now.');
    }

    public function storeProduct(CreateProductRequest $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $request->validated();
            $images = $data['images'] ?? [];
            unset($data['images']);

            return [
                'product' => $this->backofficeService->createProduct(
                    $data,
                    images: $images,
                    actor: $request->user(),
                ),
            ];
        }, 'Product created successfully.', 'Unable to create product right now.', 201);
    }

    public function showProduct(int $product): JsonResponse
    {
        return $this->respond(fn (): array => [
            'product' => $this->backofficeService->showProduct($product),
        ], 'Product retrieved successfully.', 'Unable to retrieve product right now.');
    }

    public function updateProduct(UpdateProductRequest $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $request->validated();
            $images = $data['images'] ?? [];
            unset($data['images']);

            return [
                'product' => $this->backofficeService->updateProduct(
                    $product,
                    $data,
                    images: $images,
                    actor: $request->user(),
                ),
            ];
        }, 'Product updated successfully.', 'Unable to update product right now.');
    }

    public function destroyProduct(int $product): JsonResponse
    {
        return $this->respond(function () use ($product): array {
            $this->backofficeService->deleteProduct($product);

            return [];
        }, 'Product deleted successfully.', 'Unable to delete product right now.');
    }

    public function onlineCatalog(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'sources' => $this->onlineInventoryService->managerSources(),
            'products' => $this->onlineInventoryService->managerProducts(),
        ], 'Online catalog retrieved successfully.', 'Unable to retrieve the online catalog right now.');
    }

    public function updateOnlineSourceStatus(SourceStatusRequest $request, int $store): JsonResponse
    {
        return $this->respond(fn (): array => [
            'source' => $this->onlineInventoryService->setSourceEnabled($store, (bool) $request->validated('enabled')),
        ], 'Source status updated successfully.', 'Unable to update source status right now.');
    }

    public function updateOnlineSourceOrder(SourceOrderRequest $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'sources' => $this->onlineInventoryService->setSourceOrder($request->validated('store_ids')),
        ], 'Source order updated successfully.', 'Unable to update source order right now.');
    }

    public function updateProductOnlineSource(OnlineVisibilityRequest $request, int $product, int $store): JsonResponse
    {
        return $this->respond(fn (): array => [
            'source' => $this->onlineInventoryService->setProductSourceVisible($product, $store, (bool) $request->validated('visible')),
        ], 'Product source updated successfully.', 'Unable to update product source right now.');
    }

    public function updateProductOnlineVisibility(OnlineVisibilityRequest $request, int $product): JsonResponse
    {
        return $this->respond(fn (): array => [
            'product' => $this->onlineInventoryService->setProductOnlineVisible($product, (bool) $request->validated('visible')),
        ], 'Product online visibility updated successfully.', 'Unable to update product visibility right now.');
    }

    public function updateProductStatus(UpdateProductStatusRequest $request, int $product): JsonResponse
    {
        return $this->respond(fn (): array => [
            'product' => $this->backofficeService->updateProductStatus($product, $request->validated('status')),
        ], 'Product status updated successfully.', 'Unable to update product status right now.');
    }

    public function productRequests(ListProductRequestsRequest $request): JsonResponse
    {
        return $this->respond(fn (): array => $this->productRequestService->requests($request->validated()), 'Product requests retrieved successfully.', 'Unable to retrieve product requests right now.');
    }

    public function productRequestLocations(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'locations' => $this->productRequestService->directAddLocations(),
        ], 'Stock locations retrieved successfully.', 'Unable to retrieve stock locations right now.');
    }

    public function addProductRequestSceneToGallery(Request $request, int $productRequest): JsonResponse
    {
        return $this->respond(fn (): array => [
            'request' => $this->productRequestService->addMarketingSceneToGallery($request->user(), $productRequest),
        ], 'Marketing scene added to the proposed gallery.', 'Unable to add the marketing scene right now.');
    }

    public function reviewProductRequest(ReviewProductRequest $request, int $productRequest): JsonResponse
    {
        return $this->respond(function () use ($request, $productRequest): array {
            $data = $request->validated();

            $images = $request->file('images', []);
            $images = is_array($images) ? $images : [];

            return [
                'request' => $this->productRequestService->review($request->user(), $productRequest, $data, $data['gallery'] ?? null, $images),
            ];
        }, 'Product request reviewed successfully.', 'Unable to review product request right now.');
    }

    public function restockComparison(RestockComparisonRequest $request, int $productRequest): JsonResponse
    {
        return $this->respond(fn (): array => [
            'comparison' => $this->restockReviewService->comparison($productRequest, (int) ($request->validated('days') ?? 30)),
        ], 'Restock comparison retrieved successfully.', 'Unable to retrieve restock comparison right now.');
    }

    public function allocateRestockLine(AllocateRestockLineRequest $request, int $productRequest): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $productRequest): JsonResponse {
            $allocation = $this->restockReviewService->allocate($request->user(), $productRequest, $request->validated());

            return response()->json([
                'message' => 'Restock allocation created successfully.',
                'data' => ['allocation' => $allocation],
            ], $allocation['replayed'] ? 200 : 201);
        }, 'Unable to allocate this restock line right now.', 'Unable to allocate this restock line right now.', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function updateRestockLine(UpdateRestockLineRequest $request, int $productRequest, string $action): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $productRequest, $action): JsonResponse {
            $action = match ($action) {
                'awaiting-purchase' => 'awaiting_purchase',
                'reopen' => 'reopened',
                'complete' => 'completed',
                'close' => 'closed',
            };
            $line = $this->restockReviewService->transition(
                $request->user(),
                $productRequest,
                $action,
                $request->validated('idempotency_key'),
                $request->validated('reason'),
            );

            return response()->json([
                'message' => 'Restock request line updated successfully.',
                'data' => ['line' => $line],
            ], $line['replayed'] ? 200 : 201);
        }, 'Unable to update this restock line right now.', 'Unable to update this restock line right now.', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function directAddProductRequest(AddStockRequest $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $request->validated();
            $store = Store::query()->findOrFail((int) $data['store_id']);

            return [
                'request' => $this->productRequestService->directAdd($request->user(), $store, $data, $data['images'] ?? []),
            ];
        }, 'Stock added successfully.', 'Unable to add stock right now.', 201);
    }

    public function orders(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'orders' => $this->backofficeService->orders($request->query()),
        ], 'Orders retrieved successfully.', 'Unable to retrieve orders right now.');
    }

    public function orderFulfillmentTasks(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'tasks' => $this->orderFulfillmentService->sourceTasks($this->warehouseStore()),
        ], 'Warehouse fulfillment tasks retrieved successfully.', 'Unable to retrieve warehouse fulfillment tasks right now.');
    }

    public function handoffOrderFulfillmentTask(Request $request, int $allocation): JsonResponse
    {
        return $this->respond(fn (): array => [
            'task' => $this->orderFulfillmentService->handoff($this->warehouseStore(), $allocation, $request->user()),
        ], 'Warehouse fulfillment handoff recorded successfully.', 'Unable to record warehouse fulfillment handoff right now.');
    }

    public function undoOrderFulfillmentHandoff(Request $request, int $allocation): JsonResponse
    {
        return $this->respond(fn (): array => [
            'task' => $this->orderFulfillmentService->undoHandoff($this->warehouseStore(), $allocation, $request->user()),
        ], 'Warehouse fulfillment handoff taken back successfully.', 'Unable to take the warehouse fulfillment handoff back right now.');
    }

    public function reportOrderFulfillmentShortage(ReportShortageRequest $request, int $allocation): JsonResponse
    {
        return $this->respond(fn (): array => [
            'task' => $this->orderFulfillmentService->reportShortage($this->warehouseStore(), $allocation, $request->user(), $request->validated('note')),
        ], 'Warehouse fulfillment shortage reported successfully.', 'Unable to report warehouse fulfillment shortage right now.');
    }

    public function addOrderFulfillmentMessage(SendOrderFulfillmentMessageRequest $request, int $allocation): JsonResponse
    {
        return $this->respond(fn (): array => [
            'message_item' => $this->orderFulfillmentService->sourceMessage($this->warehouseStore(), $allocation, $request->user(), $request->validated('body')),
        ], 'Warehouse fulfillment message sent successfully.', 'Unable to send warehouse fulfillment message right now.', 201);
    }

    public function showOrder(int $order): JsonResponse
    {
        return $this->respond(fn (): array => [
            'order' => $this->backofficeService->showOrder($order),
        ], 'Order retrieved successfully.', 'Unable to retrieve order right now.');
    }

    public function updateOrderStatus(OrderStatusRequest $request, int $order): JsonResponse
    {
        return $this->respond(fn (): array => [
            'order' => $this->backofficeService->updateOrderStatus($order, $request->validated('status'), actor: $request->user()),
        ], 'Order status updated successfully.', 'Unable to update order status right now.');
    }

    public function messages(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'messages' => $this->backofficeService->messages($request->query()),
        ], 'Messages retrieved successfully.', 'Unable to retrieve messages right now.');
    }

    public function updateMessageStatus(MessageStatusRequest $request, string $kind, int $message): JsonResponse
    {
        return $this->respond(fn (): array => [
            'message_item' => $this->backofficeService->updateMessageStatus($kind, $message, $request->validated()),
        ], 'Message updated successfully.', 'Unable to update message right now.');
    }

    public function notifications(ListNotificationsRequest $request): JsonResponse
    {
        return $this->respond(fn (): array => $this->backofficeService->notifications(null, $request->user(), $request->validated()), 'Notifications retrieved successfully.', 'Unable to retrieve notifications right now.');
    }

    public function markNotificationRead(Request $request, int $notification): JsonResponse
    {
        return $this->respond(fn (): array => [
            'notification' => $this->backofficeService->markNotificationRead($notification, null, $request->user()),
        ], 'Notification marked as read successfully.', 'Unable to update notification right now.');
    }

    public function markAllNotificationsRead(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $this->backofficeService->markAllNotificationsRead(null, $request->user());

            return [];
        }, 'All notifications marked as read successfully.', 'Unable to update notifications right now.');
    }

    public function profile(Request $request): JsonResponse
    {
        return $this->respond(fn () => [
            'profile' => $this->backofficeService->profile($request->user()),
        ], 'Profile retrieved successfully.', 'Unable to retrieve profile right now.');
    }

    public function updateProfile(UpdateProfileRequest $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'profile' => $this->backofficeService->updateProfile($request->user(), $request->validated()),
        ], 'Profile updated successfully.', 'Unable to update profile right now.');
    }

    public function updatePassword(UpdatePasswordRequest $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $this->backofficeService->updatePassword($request->user(), $request->validated('current_password'), $request->validated('password'));
            $request->endPortalSession();

            return [];
        }, 'Password updated successfully.', 'Unable to update password right now.');
    }

    /** These changes end every session of the account, also the one of this same request. */
    private function refuseOwnAccount(Request $request, int $user): void
    {
        if ($request->user()->id === $user) {
            abort(response()->json([
                'code' => 'own_account',
                'message' => 'You cannot disable your own account, or change its role or password here.',
            ], 409));
        }
    }

    private function respond(callable $callback, string $message, string $errorMessage, int $status = 200): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($callback, $message, $status): JsonResponse {
            return response()->json([
                'message' => $message,
                'data' => $callback(),
            ], $status);
        }, $errorMessage, $errorMessage, translateHttpExceptions: true, translateModelNotFound: true);
    }

    private function warehouseStore(): Store
    {
        return Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
    }
}
