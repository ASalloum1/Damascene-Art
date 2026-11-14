<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\PointOfSaleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

class PortalController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly BackofficeService $backofficeService,
        private readonly PointOfSaleService $pointOfSaleService,
    ) {}

    public function dashboard(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->backofficeService->dashboard($store), 'Dashboard retrieved successfully.', 'Unable to retrieve dashboard right now.');
    }

    public function inventory(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->backofficeService->inventory($store), 'Inventory retrieved successfully.', 'Unable to retrieve inventory right now.');
    }

    public function reports(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => $this->backofficeService->reports($store), 'Reports retrieved successfully.', 'Unable to retrieve reports right now.');
    }

    public function products(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'products' => $this->backofficeService->products($request->query(), $store),
        ], 'Products retrieved successfully.', 'Unable to retrieve products right now.');
    }

    public function posProducts(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $this->validateApiRequest($request, [
                'search' => ['required', 'string', 'max:100'],
            ]);

            return [
                'products' => $this->pointOfSaleService->searchProducts($store, trim($data['search'])),
            ];
        }, 'POS products retrieved successfully.', 'Unable to retrieve POS products right now.');
    }

    public function confirmPosSale(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $this->validateApiRequest($request, [
                'confirmation_key' => ['required', 'uuid'],
                'items' => ['required', 'array', 'min:1', 'max:100'],
                'items.*.product_id' => ['required', 'integer', 'min:1', 'distinct'],
                'items.*.quantity' => ['required', 'integer', 'min:1'],
                'items.*.unit_price' => ['nullable', 'numeric', 'min:0', 'decimal:0,2'],
                'final_total' => ['nullable', 'numeric', 'min:0', 'decimal:0,2'],
            ]);

            return [
                'sale' => $this->pointOfSaleService->confirmSale($store, $request->user(), $data),
            ];
        }, 'POS sale confirmed successfully.', 'Unable to confirm POS sale right now.', 201);
    }

    public function storeProduct(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request): array {
            $data = $this->validateApiRequest($request, [
                'name' => ['required', 'string', 'max:255'],
                'category_id' => ['nullable', 'integer', 'exists:categories,id'],
                'category_name' => ['nullable', 'string', 'max:255'],
                'price' => ['nullable', 'numeric', 'min:0'],
                'old_price' => ['nullable', 'numeric', 'min:0'],
                'new_price' => ['nullable', 'numeric', 'min:0'],
                'quantity' => ['nullable', 'integer', 'min:0'],
                'amount' => ['nullable', 'integer', 'min:0'],
                'image' => ['nullable', 'string', 'max:255'],
                'status' => ['nullable', 'string', 'max:255'],
                'average_rate' => ['nullable', 'numeric', 'min:0'],
            ]);

            return [
                'product' => $this->backofficeService->createProduct($data, $store),
            ];
        }, 'Product created successfully.', 'Unable to create product right now.', 201);
    }

    public function showProduct(Request $request, int $product): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'product' => $this->backofficeService->showProduct($product, $store),
        ], 'Product retrieved successfully.', 'Unable to retrieve product right now.');
    }

    public function updateProduct(Request $request, int $product): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $product): array {
            $data = $this->validateApiRequest($request, [
                'name' => ['sometimes', 'string', 'max:255'],
                'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
                'category_name' => ['sometimes', 'nullable', 'string', 'max:255'],
                'price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
                'old_price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
                'new_price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
                'quantity' => ['sometimes', 'nullable', 'integer', 'min:0'],
                'amount' => ['sometimes', 'nullable', 'integer', 'min:0'],
                'image' => ['sometimes', 'nullable', 'string', 'max:255'],
                'status' => ['sometimes', 'nullable', 'string', 'max:255'],
                'average_rate' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            ]);

            return [
                'product' => $this->backofficeService->updateProduct($product, $data, $store),
            ];
        }, 'Product updated successfully.', 'Unable to update product right now.');
    }

    public function destroyProduct(Request $request, int $product): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($product): array {
            $this->backofficeService->deleteProduct($product, $store);

            return [];
        }, 'Product deleted successfully.', 'Unable to delete product right now.');
    }

    public function updateProductStatus(Request $request, int $product): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $product): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'max:255'],
            ]);

            return [
                'product' => $this->backofficeService->updateProductStatus($product, $data['status'], $store),
            ];
        }, 'Product status updated successfully.', 'Unable to update product status right now.');
    }

    public function orders(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'orders' => $this->backofficeService->orders($request->query(), $store),
        ], 'Orders retrieved successfully.', 'Unable to retrieve orders right now.');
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
        return $this->respond($request, fn (Store $store): array => [
            'messages' => $this->backofficeService->messages($request->query(), $store),
        ], 'Messages retrieved successfully.', 'Unable to retrieve messages right now.');
    }

    public function updateMessageStatus(Request $request, string $kind, int $message): JsonResponse
    {
        return $this->respond($request, function (Store $store) use ($request, $kind, $message): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'max:255'],
                'reply' => ['nullable', 'string'],
            ]);

            return [
                'message_item' => $this->backofficeService->updateMessageStatus($kind, $message, $data, $store),
            ];
        }, 'Message updated successfully.', 'Unable to update message right now.');
    }

    public function notifications(Request $request): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'notifications' => $this->backofficeService->notifications($store),
        ], 'Notifications retrieved successfully.', 'Unable to retrieve notifications right now.');
    }

    public function markNotificationRead(Request $request, int $notification): JsonResponse
    {
        return $this->respond($request, fn (Store $store): array => [
            'notification' => $this->backofficeService->markNotificationRead($notification, $store),
        ], 'Notification marked as read successfully.', 'Unable to update notification right now.');
    }

    public function markAllNotificationsRead(Request $request): JsonResponse
    {
        return $this->respond($request, function (Store $store): array {
            $this->backofficeService->markAllNotificationsRead($store);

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
                'email' => ['sometimes', 'email', 'max:255', 'unique:users,email,'.$request->user()->id],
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
                'password' => ['required', 'string', 'min:8', 'confirmed'],
            ]);

            $this->backofficeService->updatePassword($request->user(), $data['current_password'], $data['password']);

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
    ): JsonResponse {
        return $this->handleRequestFailure(function () use ($request, $callback, $message, $status, $needsStore): JsonResponse {
            $store = $needsStore ? $this->resolveStore($request) : null;

            return response()->json([
                'message' => $message,
                'data' => $needsStore ? $callback($store) : $callback(),
            ], $status);
        }, $errorMessage, $errorMessage, translateHttpExceptions: true);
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
