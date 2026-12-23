<?php

namespace App\Services\backoffice;

use App\Mail\OrderCancelledMail;
use App\Mail\ReviewReplyMail;
use App\Mail\StoreRatingMail;
use App\Models\Admin;
use App\Models\Cart;
use App\Models\Category;
use App\Models\ContactUs;
use App\Models\Conversation;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\ReviewModerationEvent;
use App\Models\SpecialCoupon;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Models\User;
use App\Services\Auth\CustomerEmailChangeService;
use App\Services\Auth\PortalActorAccess;
use App\Services\Auth\RevokeUserCredentials;
use App\Services\customers\OrderTotals;
use App\Services\messaging\FulfillmentStatusAnnouncer;
use App\Services\messaging\SupportConversationService;
use App\Services\online\NoDefectRefusalCounts;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\OrderRefusalService;
use App\Services\shared\NotificationService;
use App\Services\shared\ProductImageGalleryService;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\DomesticDelivery;
use App\Support\ReviewAnalysis;
use App\Support\ReviewVisibility;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class BackofficeService
{
    public function __construct(
        private readonly NotificationService $notificationService,
        private readonly ProductImageGalleryService $galleryService,
        private readonly FulfillmentStatusAnnouncer $fulfillmentStatusAnnouncer,
        private readonly CategoryCreator $categoryCreator,
        private readonly OnlineOrderFulfillmentService $onlineFulfillment,
        private readonly OrderRefusalService $orderRefusals,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function dashboard(?Store $store = null): array
    {
        $orders = $this->orderQuery($store)->get();
        $productsQuery = Product::query()
            ->with('category');
        $products = $productsQuery->get();
        $customersCount = Customer::query()->count();
        $today = BusinessDay::today();
        $recentRefusals = $store ? [] : NoDefectRefusalCounts::forCustomers($orders->take(10)->pluck('customer_id'));

        return [
            'summary' => [
                'total_sales' => round($orders->sum(fn (Cart $cart) => $this->calculateScopedMerchandiseTotal($cart, $store)[1]), 2),
                'new_orders_today' => $orders->filter(fn (Cart $cart) => $this->orderDay($cart)?->date() === $today->date())->count(),
                'active_products' => $products->filter(fn (Product $product) => ApiPresenter::normalizeProductStatus($product->status) === 'active')->count(),
                'new_customers' => Customer::query()
                    ->where('created_at', '>=', now()->subWeek())
                    ->count(),
            ],
            'recent_orders' => $orders
                ->take(10)
                ->map(fn (Cart $cart): array => $this->mapOrder($cart, $store, $recentRefusals))
                ->values()
                ->all(),
            'top_products' => $this->topProducts($store)->take(5)->all(),
            'sales_last_7_days' => $this->salesLastDays(7, $today, $store),
        ];
    }

    private function orderDay(Cart $cart): ?BusinessDay
    {
        $at = $cart->placed_at ?? $cart->created_at;

        return $at ? BusinessDay::containing($at) : null;
    }

    /**
     * @return array<string, mixed>
     */
    public function analytics(): array
    {
        $orders = $this->orderQuery()->get();

        return [
            'monthly_revenue' => $this->monthlyRevenue($orders),
            'orders_by_status' => $this->ordersByStatus($orders),
            'top_products' => $this->topProducts()->take(10)->all(),
            'recent_activities' => $this->recentActivities(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function financials(): array
    {
        // Cash on delivery was never paid for a refused parcel: no payment and no refund (#297).
        $orders = $this->withoutRefused($this->orderQuery()->get());
        $transactions = $orders
            ->map(fn (Cart $cart): array => $this->mapTransaction($cart))
            ->values();

        return [
            'summary' => [
                'total_revenue' => round($transactions->where('type', 'دفعة')->sum('amount'), 2),
                'refunds_total' => round($transactions->where('type', 'استرداد')->sum('amount'), 2),
                'average_order_value' => round((float) $transactions->where('type', 'دفعة')->avg('amount'), 2),
                'completed_transactions' => $transactions->where('status', 'مكتملة')->count(),
            ],
            'transactions' => $transactions->all(),
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function users(array $filters = []): array
    {
        $users = User::query()
            ->with(['admin', 'customer', 'storeManager.store'])
            ->when($filters['search'] ?? null, function ($query, string $search): void {
                $query->where(function ($nested) use ($search): void {
                    $nested
                        ->where('first_name', 'like', '%'.$search.'%')
                        ->orWhere('last_name', 'like', '%'.$search.'%')
                        ->orWhere('email', 'like', '%'.$search.'%');
                });
            })
            ->when($filters['role'] ?? null, fn ($query, string $role) => $query->where('type', $this->normalizeRole($role)))
            ->when($filters['status'] ?? null, fn ($query, string $status) => $query->where('status', ApiPresenter::normalizeUserStatus($status)))
            ->latest('id')
            ->get();
        $noDefectRefusals = NoDefectRefusalCounts::forCustomers($users->map(fn (User $user) => $user->customer?->id));

        return $users
            ->map(fn (User $user): array => $this->mapUser($user, $noDefectRefusals))
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function createUser(array $data): array
    {
        $user = DB::transaction(function () use ($data): User {
            $type = $this->normalizeRole((string) ($data['role'] ?? 'customers'));
            $status = ApiPresenter::normalizeUserStatus((string) ($data['status'] ?? 'active'));

            $user = User::query()->create([
                'first_name' => $data['first_name'],
                'last_name' => $data['last_name'],
                'phone' => $data['phone'] ?? null,
                'email' => $data['email'],
                'password' => $data['password'],
                'address' => $data['address'] ?? null,
                'type' => $type,
                'status' => $status,
            ]);

            $this->ensureActorRelation($user, $type, $status);

            if ($type === 'store-manager' && ! empty($data['store_id'])) {
                $this->assignManagerStore($user->storeManager, (int) $data['store_id']);
            }

            if ($type === 'online-manager') {
                $this->assignOnlineStoreManager($user);
            }

            return $user->fresh(['admin', 'customer', 'storeManager.store']);
        });

        return $this->mapUser($user);
    }

    /**
     * @return array<string, mixed>
     */
    public function showUser(int $userId): array
    {
        $user = User::query()
            ->with(['admin', 'customer', 'storeManager.store'])
            ->find($userId);

        if (! $user) {
            throw new HttpException(404, 'User not found.');
        }

        return $this->mapUser($user);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function updateUser(int $userId, array $data): array
    {
        $user = User::query()->with(['admin', 'customer', 'storeManager.store'])->find($userId);

        if (! $user) {
            throw new HttpException(404, 'User not found.');
        }

        return DB::transaction(function () use ($user, $data): array {
            $user = User::query()->with(['admin', 'customer', 'storeManager.store'])->lockForUpdate()->findOrFail($user->id);
            $previousType = $user->type;
            $previousStatus = ApiPresenter::normalizeUserStatus((string) $user->status);
            $previousEmail = $user->email;
            $type = $this->normalizeRole((string) ($data['role'] ?? $user->type));
            $status = ApiPresenter::normalizeUserStatus((string) ($data['status'] ?? $user->status));

            $user->forceFill([
                'first_name' => $data['first_name'] ?? $user->first_name,
                'last_name' => $data['last_name'] ?? $user->last_name,
                // A nullable field sent empty is cleared; a field left out keeps its value.
                'phone' => array_key_exists('phone', $data) ? $data['phone'] : $user->phone,
                'email' => $data['email'] ?? $user->email,
                'address' => array_key_exists('address', $data) ? $data['address'] : $user->address,
                'type' => $type,
                'status' => $status,
            ])->save();
            CustomerEmailChangeService::addressSaved($user, $previousEmail, byAdmin: true);

            if ($previousType !== $type || ($previousStatus !== 'disabled' && $status === 'disabled')) {
                app(RevokeUserCredentials::class)->revoke($user);
            }

            $this->ensureActorRelation($user, $type, $status);
            // A customer or stores manager made a store manager has just got its manager record.
            $user->load('storeManager');

            if ($type === 'store-manager' && array_key_exists('store_id', $data) && $user->storeManager) {
                $this->assignManagerStore($user->storeManager, $data['store_id'] === null ? null : (int) $data['store_id']);
            }

            if ($previousType === 'online-manager' && $type !== 'online-manager') {
                $this->releaseOnlineStoreManager($user);
            }

            // A store manager who becomes a stores manager or a customer no longer runs a branch. One who becomes
            // the online manager keeps it, so assignOnlineStoreManager refuses until the branch is cleared (ADR 0006).
            if ($previousType === 'store-manager' && in_array($type, ['admin', 'customers'], true) && $user->storeManager) {
                $this->assignManagerStore($user->storeManager, null);
            }

            if ($type === 'online-manager') {
                $this->assignOnlineStoreManager($user);
            }

            return $this->mapUser($user->fresh(['admin', 'customer', 'storeManager.store']));
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function updateUserStatus(int $userId, string $status): array
    {
        return DB::transaction(function () use ($userId, $status): array {
            $user = User::query()->with('storeManager.store')->lockForUpdate()->find($userId);
            if (! $user) {
                throw new HttpException(404, 'User not found.');
            }
            $previousStatus = ApiPresenter::normalizeUserStatus((string) $user->status);
            $normalizedStatus = ApiPresenter::normalizeUserStatus($status);
            $user->forceFill(['status' => $normalizedStatus])->save();
            if ($previousStatus !== 'disabled' && $normalizedStatus === 'disabled') {
                app(RevokeUserCredentials::class)->revoke($user);
            }
            if ($user->storeManager) {
                $user->storeManager->forceFill([
                    'status' => $normalizedStatus,
                ])->save();
            }

            return $this->mapUser($user->fresh(['admin', 'customer', 'storeManager.store']));
        });
    }

    public function resetUserPassword(int $userId, string $password): void
    {
        $user = User::query()->find($userId);

        if (! $user) {
            throw new HttpException(404, 'User not found.');
        }

        app(RevokeUserCredentials::class)->changePassword($user, $password);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function stores(): array
    {
        return Store::query()
            ->where('kind', 'physical')
            ->with(['manager.user', 'products'])
            ->latest('id')
            ->get()
            ->map(fn (Store $store): array => $this->mapStore($store))
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function createStore(array $data): array
    {
        $store = DB::transaction(function () use ($data): Store {
            $manager = $this->findBranchManager($data['manager_id'] ?? null);
            $store = Store::query()->create([
                ...$this->branchVisit($data['visit'] ?? []),
                'store_manager_id' => $manager->id,
                'kind' => 'physical',
                'name' => $data['name'],
                'description' => $data['description'] ?? null,
                'email' => $data['email'] ?? null,
                'phone' => $data['phone'] ?? null,
                'landline' => $data['landline'] ?? null,
                'address' => $data['address'] ?? null,
                'status' => ApiPresenter::normalizeStoreStatus((string) ($data['status'] ?? 'active')),
            ]);
            $this->assignManagerStore($manager, $store->id);

            return $store;
        });

        return $this->mapStore($store->fresh(['manager.user', 'products']));
    }

    /**
     * @return array<string, mixed>
     */
    public function showStore(int $storeId): array
    {
        return $this->mapStore($this->findBranch($storeId));
    }

    /**
     * A physical branch by id. The Online store and the central warehouse are not
     * branches (ADR 0006), so the single-store routes answer as for a missing store.
     */
    private function findBranch(int $storeId, bool $forUpdate = false): Store
    {
        $store = Store::query()->where('kind', 'physical')
            ->when($forUpdate, fn ($query) => $query->lockForUpdate())
            ->find($storeId);

        if (! $store) {
            throw new HttpException(404, 'Store not found.');
        }

        return $store;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function updateStore(int $storeId, array $data): array
    {
        $store = DB::transaction(function () use ($storeId, $data): Store {
            $manager = empty($data['manager_id']) ? null : $this->findBranchManager($data['manager_id']);
            $store = $this->findBranch($storeId, forUpdate: true);
            $store->fill([
                ...Arr::only($data, ['name', 'description', 'email', 'phone', 'landline', 'address']),
                ...$this->branchVisit($data['visit'] ?? [], $store),
                'status' => ApiPresenter::normalizeStoreStatus((string) ($data['status'] ?? $store->status)),
            ])->save();
            if ($manager) {
                $this->assignManagerStore($manager, $store->id);
            }

            return $store;
        });

        return $this->mapStore($store->fresh(['manager.user', 'products']));
    }

    public static function closesBeforeOpensMessage(Request $request): string
    {
        return $request->getPreferredLanguage(['en', 'ar']) === 'ar'
            ? 'يجب أن يكون الإغلاق بعد الفتح.'
            : 'Closing time must be after opening time.';
    }

    private function branchVisit(array $visit, ?Store $store = null): array
    {
        // The request validator checks the hours first; this re-check on the locked branch guards a concurrent edit.
        $visit = Arr::only($visit, Store::VISIT_FIELDS);
        $hours = $visit + ($store?->openingHours() ?? Store::DEFAULT_HOURS);
        if ($hours['closes'] <= $hours['opens']) {
            throw ValidationException::withMessages(['visit.closes' => self::closesBeforeOpensMessage(request())]);
        }

        return $store ? $visit : $hours;
    }

    /**
     * @return array<string, mixed>
     */
    public function updateStoreStatus(int $storeId, string $status): array
    {
        return $this->updateStore($storeId, ['status' => $status]);
    }

    /**
     * The store form's manager: a store manager's record only, never the online manager's or one left by a user
     * whose role changed. A disabled store manager stays allowed. Call it inside the store write: it locks the
     * manager's account, the row a role change locks too, so the role it checks is the one the write keeps.
     */
    private function findBranchManager(mixed $managerId): StoreManager
    {
        $manager = StoreManager::query()->whereKey($managerId)->first();
        $user = $manager ? User::query()->whereKey($manager->user_id)->lockForUpdate()->first() : null;

        if (! $manager || $user?->type !== 'store-manager') {
            throw ValidationException::withMessages(['manager_id' => 'The selected manager is not a store manager.']);
        }

        return $manager;
    }

    /**
     * Gives a branch manager exactly one physical store, or none («بدون متجر»): the stores it
     * managed before are released, so the old store cannot come back on the next read.
     */
    private function assignManagerStore(StoreManager $storeManager, ?int $storeId): void
    {
        Store::query()
            ->where('store_manager_id', $storeManager->id)
            ->when($storeId !== null, fn ($query) => $query->whereKeyNot($storeId))
            ->update(['store_manager_id' => null]);

        if ($storeId !== null) {
            Store::query()->whereKey($storeId)->update(['store_manager_id' => $storeManager->id]);
        }
    }

    /** @return Collection<int, Category> */
    public function productCategoryOptions(): Collection
    {
        return Category::query()
            ->orderBy('position')
            ->orderBy('id')
            ->get(['id', 'name', 'name_en', 'is_active']);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function products(array $filters = [], ?Store $store = null): array
    {
        return Product::query()
            ->with('category')
            ->when($store, fn ($query) => $query->with(['stockBalances' => fn ($balances) => $balances->where('store_id', $store->id)]))
            ->when($filters['search'] ?? null, fn ($query, string $search) => $query->where('name', 'like', '%'.$search.'%'))
            ->when(! $store && ($filters['store_id'] ?? null), fn ($query) => $query->whereHas('stockBalances', fn ($balanceQuery) => $balanceQuery->where('store_id', $filters['store_id'])))
            ->when($filters['category'] ?? null, fn ($query, string $category) => $query->whereHas('category', fn ($categoryQuery) => $categoryQuery->where('name', 'like', '%'.$category.'%')))
            ->when($filters['status'] ?? null, fn ($query, string $status) => $query->where('status', ApiPresenter::normalizeProductStatus($status)))
            ->latest('id')
            ->get()
            ->map(fn (Product $product): array => $this->mapProduct($product, $store))
            ->values()
            ->all();
    }

    public static function orderLimitRules(?int $productId = null): array
    {
        $limit = config('cart.max_quantity_per_order');

        return ['bail', 'nullable', 'numeric', 'integer', 'min:1', static function ($attribute, $value, $fail) use ($productId, $limit) {
            if ($value <= $limit) {
                return;
            }

            // Both editors resubmit the saved override, even after the global limit falls.
            if ($productId && Product::whereKey($productId)->where($attribute, $value)->exists()) {
                return;
            }

            $fail("Enter a whole number from 1 through $limit.");
        }];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function createProduct(array $data, ?Store $store = null, array $images = [], ?User $actor = null): array
    {
        $categoryId = $this->resolveCategoryId($data);
        // The location comes from stock, never from the category (ADR 0043): with a
        // store the quantity is that store's balance, without one it stays legacy stock.
        $location = $store ?? (! empty($data['store_id']) ? Store::query()->findOrFail((int) $data['store_id']) : null);
        $price = (float) ($data['price'] ?? $data['new_price'] ?? 0);
        $quantity = (int) ($data['quantity'] ?? $data['amount'] ?? 0);
        $status = $data['status'] ?? ($quantity > 0 ? 'active' : 'out_of_stock');

        $product = DB::transaction(function () use ($data, $categoryId, $location, $price, $quantity, $status, $images, $actor): Product {
            $product = Product::query()->create([
                'category_id' => $categoryId,
                'name' => $data['name'],
                'name_en' => $data['name_en'] ?? null,
                'max_quantity_per_order' => $data['max_quantity_per_order'] ?? null,
                'old_price' => $data['old_price'] ?? $price,
                'new_price' => $data['new_price'] ?? $price,
                'amount' => $location ? 0 : $quantity,
                'image' => null,
                'status' => ApiPresenter::normalizeProductStatus((string) $status),
                'average_rate' => $data['average_rate'] ?? 0,
            ]);
            if ($location) {
                StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $location->id, 'quantity' => $quantity]);
            }

            if ($images !== []) {
                if (! $actor) {
                    throw new HttpException(401, 'A staff session is required to upload product images.');
                }
                $this->galleryService->upload($product, $images, $actor);
            }

            return $product->fresh();
        });

        $this->notificationService->notifyLowStock($product->fresh('category'));

        return $this->mapProduct($product->fresh('category'));
    }

    /**
     * @return array<string, mixed>
     */
    public function showProduct(int $productId, ?Store $store = null): array
    {
        $product = $this->resolveProduct($productId, $store);

        return $this->mapProduct($product, $store);
    }

    /**
     * Edit the shared catalog card without changing stock or status.
     *
     * @param  array{name?:string,name_en?:string|null,details?:string|null,price?:float|int|string,category_id?:int|null,max_quantity_per_order?:int|null}  $data
     * @return array<string, mixed>
     */
    public function updateCard(int $productId, array $data): array
    {
        $product = Product::query()->findOrFail($productId);
        $product->forceFill(array_filter([
            'name' => $data['name'] ?? null,
            'new_price' => isset($data['price']) ? (float) $data['price'] : null,
        ], fn ($value): bool => $value !== null) + array_intersect_key($data, array_flip(['name_en', 'details', 'max_quantity_per_order']))
            + (array_key_exists('category_id', $data) ? ['category_id' => $this->resolveCategoryId($data)] : []))->save();

        return $this->mapProduct($product->fresh('category'));
    }

    public function updateProduct(int $productId, array $data, ?Store $store = null, array $images = [], ?User $actor = null): array
    {
        $product = $this->resolveProduct($productId, $store);

        // Admin edits set a catalog-wide category or clear it with an explicit null.
        // Editing the shared card never places the product or infers status from the legacy amount.
        $categoryId = $this->resolveCategoryId($data, $product);

        $price = (float) ($data['price'] ?? $data['new_price'] ?? $product->new_price ?? 0);
        $quantity = (int) ($data['quantity'] ?? $data['amount'] ?? $product->amount);
        $requestedStatus = $data['status'] ?? null;

        // products.image mirrors the gallery primary; it is never written directly.
        unset($data['image']);

        DB::transaction(function () use ($productId, $data, $categoryId, $price, $quantity, $requestedStatus, $images, $actor): void {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::table('products')->where('id', $productId)->update(['image' => DB::raw('image')]);
            }
            $lockedProduct = Product::query()->whereKey($productId)->lockForUpdate()->firstOrFail();
            $usesLegacyQuantity = isset($data['quantity']) || isset($data['amount']);
            $defaultStatus = $usesLegacyQuantity && $quantity <= 0 ? 'out_of_stock' : $lockedProduct->status;
            $lockedProduct->forceFill([
                'category_id' => $categoryId,
                'name' => $data['name'] ?? $lockedProduct->name,
                // Only the admin form sends it; an empty field removes it (ADR 0038).
                'name_en' => array_key_exists('name_en', $data) ? $data['name_en'] : $lockedProduct->name_en,
                'max_quantity_per_order' => array_key_exists('max_quantity_per_order', $data) ? $data['max_quantity_per_order'] : $lockedProduct->max_quantity_per_order,
                'details' => array_key_exists('details', $data) ? $data['details'] : $lockedProduct->details,
                'old_price' => $data['old_price'] ?? $lockedProduct->old_price ?? $price,
                'new_price' => $data['new_price'] ?? $price,
                'amount' => $quantity,
                'status' => ApiPresenter::normalizeProductStatus((string) ($requestedStatus ?? $defaultStatus)),
                'average_rate' => $data['average_rate'] ?? $lockedProduct->average_rate,
            ])->save();

            if ($images !== []) {
                if (! $actor) {
                    throw new HttpException(401, 'A staff session is required to upload product images.');
                }
                $this->galleryService->upload($lockedProduct, $images, $actor);
            }
        });

        $product = $product->fresh();

        $this->notificationService->notifyLowStock($product->fresh('category'));

        return $this->mapProduct($product->fresh('category'));
    }

    public function deleteProduct(int $productId, ?Store $store = null): void
    {
        $product = $this->resolveProduct($productId, $store);

        DB::transaction(function () use ($product): void {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::table('products')->where('id', $product->id)->update(['image' => DB::raw('image')]);
            }
            $lockedProduct = Product::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            abort_if($lockedProduct->pending_initial_gallery_request_id !== null, 409, 'A product with an unpublished initial gallery cannot be deleted.');
            $this->galleryService->lockForGalleryChange($lockedProduct);

            if (StockTransfer::query()->where('product_id', $lockedProduct->id)->whereNull('completed_at')->exists()) {
                throw ValidationException::withMessages([
                    'product' => 'This product cannot be deleted while a transfer is still open.',
                ]);
            }

            $lockedProduct->delete();
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function updateProductStatus(int $productId, string $status, ?Store $store = null): array
    {
        return $this->updateProduct($productId, ['status' => $status], $store);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function orders(array $filters = [], ?Store $store = null): array
    {
        $orders = $this->orderQuery($store)
            ->when($filters['search'] ?? null, function ($query, string $search): void {
                $query->where(function ($nested) use ($search): void {
                    $nested
                        ->where('order_number', 'like', '%'.$search.'%')
                        ->orWhereHas('customer.user', fn ($userQuery) => $userQuery
                            ->where('first_name', 'like', '%'.$search.'%')
                            ->orWhere('last_name', 'like', '%'.$search.'%'));
                });
            })
            ->when($filters['status'] ?? null, fn ($query, string $status) => $query->where('status', ApiPresenter::normalizeOrderStatus($status)))
            ->when($filters['payment_method'] ?? null, fn ($query, string $paymentMethod) => $query->where('payment_method', ApiPresenter::normalizePaymentMethod($paymentMethod)))
            ->get();
        $noDefectRefusals = $store ? [] : NoDefectRefusalCounts::forCustomers($orders->pluck('customer_id'));

        return $orders
            ->map(fn (Cart $cart): array => $this->mapOrder($cart, $store, $noDefectRefusals))
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    public function showOrder(int $orderId, ?Store $store = null): array
    {
        $cart = $this->orderQuery($store)->whereKey($orderId)->first();

        if (! $cart) {
            throw new HttpException(404, 'Order not found.');
        }

        return $this->mapOrder($cart, $store);
    }

    /**
     * @return array<string, mixed>
     */
    public function updateOrderStatus(int $orderId, string $status, ?Store $store = null, ?User $actor = null): array
    {
        $cart = $this->orderQuery($store)->whereKey($orderId)->first();

        if (! $cart) {
            throw new HttpException(404, 'Order not found.');
        }

        $newStatus = ApiPresenter::normalizeOrderStatus($status);

        // Only the online manager records a parcel refused at the door (#297).
        if ($newStatus === 'refused') {
            throw new HttpException(409, 'Only the online manager records a refused delivery.');
        }

        $completedAllocatedOrder = false;
        DB::transaction(function () use ($cart, $newStatus, $actor, &$completedAllocatedOrder): void {
            // Everything below decides from this row: another click can have changed the order since $cart was read.
            $lockedCart = Cart::query()->whereKey($cart->id)->lockForUpdate()->firstOrFail();
            $currentStatus = ApiPresenter::normalizeOrderStatus($lockedCart->status);
            if ($newStatus === 'processing' && $currentStatus !== 'processing') {
                throw new HttpException(409, 'Preparation starts when the online manager confirms a source receipt.');
            }
            if ($newStatus === 'shipped' && $currentStatus !== 'shipped') {
                throw new HttpException(409, 'Only the online manager can ship an order with an agreed shipping price.');
            }
            if ($newStatus === 'completed' && ! in_array($currentStatus, ['shipped', 'completed'], true)) {
                throw new HttpException(409, 'Only shipped orders can be delivered.');
            }
            if ($lockedCart->productCarts()->whereHas('allocations')->exists()) {
                // The Admin records «تم التسليم» under the online manager's rule (#297, FR-014).
                if ($newStatus === 'completed') {
                    $this->onlineFulfillment->markDelivered($lockedCart, $actor);
                    $completedAllocatedOrder = true;

                    return;
                }
                if ($newStatus === $currentStatus) {
                    return;
                }

                throw new HttpException(409, 'Allocated orders must follow the online fulfillment workflow.');
            }
            if (in_array($newStatus, ['cancelled', 'returned'], true) && ! in_array($currentStatus, ['cancelled', 'returned'], true)) {
                foreach ($lockedCart->productCarts as $productCart) {
                    $product = $productCart->product;

                    if (! $product) {
                        continue;
                    }

                    $product->forceFill([
                        'amount' => (int) $product->amount + (int) $productCart->count,
                        'status' => 'active',
                    ])->save();
                }
            }

            if (! in_array($newStatus, ['cancelled', 'returned'], true) && in_array($currentStatus, ['cancelled', 'returned'], true)) {
                foreach ($lockedCart->productCarts as $productCart) {
                    $product = $productCart->product;

                    if (! $product) {
                        continue;
                    }

                    $remainingStock = max(0, (int) $product->amount - (int) $productCart->count);

                    $product->forceFill([
                        'amount' => $remainingStock,
                        'status' => $remainingStock > 0 ? $product->status : 'out_of_stock',
                    ])->save();

                    $this->notificationService->notifyLowStock($product);
                }
            }

            $lockedCart->forceFill([
                'status' => $newStatus,
                ...($newStatus === 'completed' && $currentStatus !== 'completed' ? ['delivered_by_user_id' => $actor?->id] : []),
            ])->save();
            if ($newStatus === 'cancelled' && ! in_array($currentStatus, ['cancelled', 'returned', 'refused', 'completed'], true)) {
                Mail::send(new OrderCancelledMail($lockedCart));
            }
            // The date of the first delivery is kept, so an order delivered again after a correction is not asked about twice.
            if ($newStatus === 'completed' && $lockedCart->wasChanged('completed_at')) {
                Mail::send(new StoreRatingMail($lockedCart));
            }
        });

        // 16.19: completing a shipped online order updates its open online order page.
        if ($completedAllocatedOrder) {
            $this->fulfillmentStatusAnnouncer->announce($cart->id, 'BackofficeService.updateOrderStatus');
        }

        return $this->mapOrder($cart->fresh(['productCarts.product.category', 'productCarts.allocations.store', 'shipping', 'customer.user', ...self::ORDER_OUTCOME_RELATIONS]), $store);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function coupons(): array
    {
        $publicCoupons = Coupon::query()
            ->with('admin.user')
            ->latest('id')
            ->get()
            ->map(fn (Coupon $coupon): array => $this->mapCoupon($coupon, 'public'));

        $vipCoupons = SpecialCoupon::query()
            ->with(['admin.user', 'customer.user'])
            ->latest('id')
            ->get()
            ->map(fn (SpecialCoupon $coupon): array => $this->mapCoupon($coupon, 'vip'));

        return $publicCoupons->concat($vipCoupons)->values()->all();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function createCoupon(?Admin $admin, array $data, ?User $actor = null): array
    {
        $creatorUserId = $actor?->id ?? $admin?->user_id;

        if (($data['audience'] ?? 'public') === 'vip') {
            $coupon = SpecialCoupon::query()->create([
                'admin_id' => $admin?->id,
                'created_by_user_id' => $creatorUserId,
                'customer_id' => $data['customer_ids'][0],
                'name' => $data['name'],
                'code' => strtoupper($data['code']),
                'type' => $data['type'],
                'value' => $data['value'],
                'is_active' => (bool) ($data['is_active'] ?? true),
            ]);

            return $this->mapCoupon($coupon->fresh(['admin.user', 'customer.user']), 'vip');
        }

        $coupon = Coupon::query()->create([
            'admin_id' => $admin?->id,
            'created_by_user_id' => $creatorUserId,
            'name' => $data['name'],
            'code' => strtoupper($data['code']),
            'type' => $data['type'],
            'value' => $data['value'],
            'is_active' => (bool) ($data['is_active'] ?? true),
        ]);

        return $this->mapCoupon($coupon->fresh('admin.user'), 'public');
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function updateCoupon(string $audience, int $couponId, array $data, ?Admin $admin = null): array
    {
        $coupon = $this->findCoupon($audience, $couponId);

        if ($coupon instanceof SpecialCoupon) {
            $coupon->forceFill([
                'admin_id' => $coupon->admin_id ?? $admin?->id,
                'customer_id' => $data['customer_ids'][0] ?? $coupon->customer_id,
                'name' => $data['name'] ?? $coupon->name,
                'code' => strtoupper($data['code'] ?? $coupon->code),
                'type' => $data['type'] ?? $coupon->type,
                'value' => $data['value'] ?? $coupon->value,
                'is_active' => $data['is_active'] ?? $coupon->is_active,
            ])->save();

            return $this->mapCoupon($coupon->fresh(['admin.user', 'customer.user']), 'vip');
        }

        $coupon->forceFill([
            'admin_id' => $coupon->admin_id ?? $admin?->id,
            'name' => $data['name'] ?? $coupon->name,
            'code' => strtoupper($data['code'] ?? $coupon->code),
            'type' => $data['type'] ?? $coupon->type,
            'value' => $data['value'] ?? $coupon->value,
            'is_active' => $data['is_active'] ?? $coupon->is_active,
        ])->save();

        return $this->mapCoupon($coupon->fresh('admin.user'), 'public');
    }

    public function deleteCoupon(string $audience, int $couponId): void
    {
        $this->findCoupon($audience, $couponId)->delete();
    }

    public function findCoupon(string $audience, int $couponId): Coupon|SpecialCoupon
    {
        $coupon = match ($audience) {
            'public' => Coupon::query()->find($couponId),
            'vip' => SpecialCoupon::query()->find($couponId),
            default => null,
        };

        if (! $coupon) {
            throw new HttpException(404, 'Coupon not found.');
        }

        return $coupon;
    }

    /**
     * Whether another coupon, public or VIP, already uses this code.
     */
    public function couponCodeTaken(string $code, ?string $exceptAudience = null, ?int $exceptId = null): bool
    {
        $normalized = strtoupper(trim($code));

        return Coupon::query()
            ->whereRaw('upper(code) = ?', [$normalized])
            ->when($exceptAudience === 'public', fn ($query) => $query->whereKeyNot($exceptId))
            ->exists()
            || SpecialCoupon::query()
                ->whereRaw('upper(code) = ?', [$normalized])
                ->when($exceptAudience === 'vip', fn ($query) => $query->whereKeyNot($exceptId))
                ->exists();
    }

    /**
     * Active customers a VIP coupon can be issued to.
     *
     * @return array<int, array{id: int, name: string, email: string}>
     */
    public function couponCustomers(): array
    {
        return Customer::query()
            ->with('user')
            ->get()
            ->filter(fn (Customer $customer): bool => $customer->user !== null
                && $customer->user->type === 'customers'
                && PortalActorAccess::isActive($customer->user))
            ->map(fn (Customer $customer): array => [
                'id' => $customer->id,
                'name' => ApiPresenter::fullName($customer->user->first_name, $customer->user->last_name) ?: $customer->user->email,
                'email' => $customer->user->email,
            ])
            ->sortBy(fn (array $customer): string => mb_strtolower($customer['name']))
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function messages(array $filters = [], ?Store $store = null): array
    {
        $messages = $this->messageItems($store)
            ->when($filters['search'] ?? null, fn (Collection $collection, string $search) => $collection->filter(function (array $message) use ($search): bool {
                $haystack = implode(' ', [$message['sender'], $message['subject'], $message['preview']]);

                return str_contains(mb_strtolower($haystack), mb_strtolower($search));
            }))
            ->when($filters['type'] ?? null, fn (Collection $collection, string $type) => $collection->filter(fn (array $message) => $message['type'] === $type || $message['type_key'] === $type))
            ->when(array_key_exists('unread', $filters), fn (Collection $collection) => $collection->filter(fn (array $message) => $message['unread'] === filter_var($filters['unread'], FILTER_VALIDATE_BOOLEAN)))
            ->when($filters['status'] ?? null, fn (Collection $collection, string $status) => $collection->filter(fn (array $message) => $message['status'] === ApiPresenter::normalizeMessageStatus($status)))
            ->values();

        return $messages->all();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function updateMessageStatus(string $kind, int $messageId, array $data, ?Store $store = null): array
    {
        $model = $this->resolveMessageModel($kind, $messageId, $store);
        $status = ApiPresenter::normalizeMessageStatus((string) ($data['status'] ?? 'replied'));

        $model->forceFill([
            'status' => $status,
            'is_read' => true,
            'reply' => $data['reply'] ?? $model->reply,
        ])->save();

        return $this->mapMessage($model->fresh(['customer.user', 'store']));
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function reviews(array $filters = [], ?Store $store = null): array
    {
        $reviews = $this->reviewItems($store)
            ->when($filters['search'] ?? null, fn (Collection $collection, string $search) => $collection->filter(function (array $review) use ($search): bool {
                $haystack = implode(' ', [$review['customer'], $review['product'], $review['text']]);

                return str_contains(mb_strtolower($haystack), mb_strtolower($search));
            }))
            ->when($filters['status'] ?? null, fn (Collection $collection, string $status) => $collection->filter(fn (array $review) => $review['status'] === ApiPresenter::normalizeReviewStatus($status)))
            ->when($filters['rating'] ?? null, fn (Collection $collection, $rating) => $collection->filter(fn (array $review) => (int) $review['rating'] === (int) $rating))
            ->when($store, fn (Collection $collection) => $collection->map(fn (array $review): array => $this->withoutAnalysis($review)))
            ->values();

        return $reviews->all();
    }

    /**
     * Publish or hide a review. Hiding keeps the customer's text and records the reason (ADR 0031).
     *
     * @param  array{status?: string, reason?: string|null}  $data
     * @return array<string, mixed>
     */
    public function updateReviewStatus(string $source, int $reviewId, array $data, ?Store $store = null, ?User $actor = null): array
    {
        $review = $this->findReview($source, $reviewId, $store);
        $status = ApiPresenter::normalizeReviewStatus((string) ($data['status'] ?? 'published'));
        $reason = $status === 'rejected' ? ($data['reason'] ?? null) : null;

        DB::transaction(function () use ($review, $status, $reason, $actor): void {
            $review->forceFill([
                'status' => $status,
                'moderation_reason' => $reason,
                'moderated_at' => now(),
                'moderated_by' => $actor?->id,
            ])->save();
            ReviewModerationEvent::record($review, $this->moderationAction($status), $actor?->id, $reason);
        });

        $mapped = $this->mapReview($source, $review->fresh($this->reviewRelations($source)));

        return $store ? $this->withoutAnalysis($mapped) : $mapped;
    }

    /**
     * Set the store's public reply under a review, or remove it with a null text.
     *
     * @return array<string, mixed>
     */
    public function setReviewPublicReply(string $source, int $reviewId, ?string $text, User $actor): array
    {
        $review = $this->findReview($source, $reviewId);
        $text = $text === null ? null : trim($text);
        $hadReply = filled($review->public_reply);

        // Nobody sees a hidden review, so it takes no new reply; an earlier one may still be removed (ADR 0031).
        if ($text !== null && ReviewVisibility::effectiveStatus($review) === 'rejected') {
            throw new HttpException(422, 'A hidden review takes no public reply.');
        }

        if ($text !== null || $hadReply) {
            DB::transaction(function () use ($review, $text, $actor, $hadReply): void {
                $review->forceFill([
                    'public_reply' => $text,
                    'public_reply_at' => $text === null ? null : now(),
                    'public_reply_by' => $text === null ? null : $actor->id,
                ])->save();
                $action = match (true) {
                    $text === null => 'reply_removed',
                    $hadReply => 'reply_updated',
                    default => 'reply_added',
                };
                ReviewModerationEvent::record($review, $action, $actor->id);
            });
        }

        return $this->mapReview($source, $review->fresh($this->reviewRelations($source)));
    }

    /**
     * @return list<array{action: string, reason: string|null, actor: string|null, at: string|null}>
     */
    public function reviewEvents(string $source, int $reviewId): array
    {
        $review = $this->findReview($source, $reviewId);

        $events = ReviewModerationEvent::query()
            ->where('review_type', $review instanceof RateFeedbackProduct ? 'product' : 'store')
            ->where('review_id', $review->getKey())
            ->with('actor')
            ->orderBy('created_at')
            ->orderBy('id')
            ->get()
            ->map(fn (ReviewModerationEvent $event): array => [
                'action' => $event->action,
                'reason' => $event->reason,
                // A customer's edit names the role, as the 7-day rule's row says `system`; staff rows name the person.
                'actor' => match (true) {
                    $event->action === 'customer_edit' => 'customer',
                    $event->actor !== null => ApiPresenter::fullName($event->actor->first_name, $event->actor->last_name),
                    default => null,
                },
                'at' => $event->created_at?->toIso8601String(),
            ]);

        // The 7-day rule writes no row; while its publication stands, the log shows it at the moment it took effect.
        if (ReviewVisibility::autoPublished($review)) {
            $events->push([
                'action' => 'auto_published',
                'reason' => null,
                'actor' => 'system',
                'at' => ReviewVisibility::submittedAt($review)?->copy()->addDays(ReviewVisibility::AUTO_PUBLISH_DAYS)->toIso8601String(),
            ]);
        }

        return $events->sortBy('at')->values()->all();
    }

    /** @param array{subject:string,message:string} $data @return array{sent:bool} */
    public function replyToReview(string $source, int $reviewId, array $data): array
    {
        $review = $this->findReview($source, $reviewId);

        $recipient = $review->customer?->user;
        if (! $recipient?->email) {
            throw new HttpException(404, 'Review not found.');
        }

        Mail::to($recipient->email)->send(new ReviewReplyMail(
            reviewKind: $review instanceof RateFeedbackProduct ? 'product' : 'store',
            reviewId: $review->getKey(),
            emailSubject: $data['subject'],
            reply: $data['message'],
            customerName: ApiPresenter::fullName($recipient->first_name, $recipient->last_name),
        ));

        return ['sent' => true];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function notifications(?Store $store = null, ?User $actor = null): array
    {
        if ($store) {
            $this->notificationService->ensureStoreNotifications($store);
        } else {
            $this->notificationService->ensureAdminNotifications();
        }

        return $this->visibleNotificationsQuery($store ? 'store-manager' : 'admin', $store?->id, $actor?->id)
            ->latest()
            ->latest('id')
            ->get()
            ->map(fn (SystemNotification $notification): array => $this->mapNotification($notification))
            ->values()
            ->all();
    }

    /** @return array<int, array<string, mixed>> */
    public function onlineManagerNotifications(?User $actor = null): array
    {
        return $this->visibleNotificationsQuery('online-manager', null, $actor?->id)
            ->latest()
            ->latest('id')
            ->get()
            ->map(fn (SystemNotification $notification): array => $this->mapNotification($notification))
            ->values()
            ->all();
    }

    /** @return array<string, mixed> */
    public function markOnlineManagerNotificationRead(int $notificationId, ?User $actor = null): array
    {
        $notification = $this->visibleNotificationsQuery('online-manager', null, $actor?->id)
            ->find($notificationId);

        if (! $notification) {
            throw new HttpException(404, 'Notification not found.');
        }

        $notification->forceFill(['is_read' => true])->save();

        return $this->mapNotification($notification);
    }

    public function markAllOnlineManagerNotificationsRead(?User $actor = null): void
    {
        $this->visibleNotificationsQuery('online-manager', null, $actor?->id)->update(['is_read' => true]);
    }

    /**
     * @return array<string, mixed>
     */
    public function markNotificationRead(int $notificationId, ?Store $store = null, ?User $actor = null): array
    {
        $notification = $this->visibleNotificationsQuery($store ? 'store-manager' : 'admin', $store?->id, $actor?->id)
            ->find($notificationId);

        if (! $notification) {
            throw new HttpException(404, 'Notification not found.');
        }

        $notification->forceFill([
            'is_read' => true,
        ])->save();

        return $this->mapNotification($notification);
    }

    public function markAllNotificationsRead(?Store $store = null, ?User $actor = null): void
    {
        $this->notificationService->markAllRead(
            $store ? 'store-manager' : 'admin',
            $store?->id,
            $actor?->id,
        );
    }

    private function visibleNotificationsQuery(string $audience, ?int $storeId, ?int $userId)
    {
        return SystemNotification::query()->where(function ($query) use ($audience, $storeId, $userId): void {
            $query->where(function ($shared) use ($audience, $storeId): void {
                $shared->whereNull('user_id')
                    ->where('audience', $audience)
                    ->when($storeId !== null, fn ($q) => $q->where('store_id', $storeId))
                    ->when($audience === 'store-manager', fn ($q) => $q->where('type', '!=', 'message'));
            });

            // Transfer notices are addressed to the physical location, including the online store.
            if ($audience === 'online-manager') {
                $query->orWhere(function ($transfer): void {
                    $transfer->whereNull('user_id')
                        ->where('audience', 'store-manager')
                        ->where('type', 'transfer')
                        ->whereHas('store', fn ($store) => $store->where('system_key', 'online-store'));
                });
            }

            if ($userId !== null) {
                $query->orWhere('user_id', $userId);
            }
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function inventory(Store $store): array
    {
        $products = Product::query()
            ->with(['category', 'stockBalances' => fn ($query) => $query->where('store_id', $store->id)])
            ->latest('id')
            ->get();
        $quantityFor = fn (Product $product): int => (int) ($product->stockBalances->first()?->quantity ?? 0);

        return [
            'summary' => [
                'total_products' => $products->count(),
                'low_stock_count' => $products->filter(fn (Product $product) => $quantityFor($product) > 0 && $quantityFor($product) <= 5)->count(),
                'out_of_stock_count' => $products->filter(fn (Product $product) => $quantityFor($product) === 0)->count(),
            ],
            'alerts' => $products
                ->filter(fn (Product $product) => $quantityFor($product) <= 5)
                ->map(fn (Product $product): array => [
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'category' => $product->category?->name,
                    'current_quantity' => $quantityFor($product),
                    'minimum_quantity' => 5,
                    'status' => $quantityFor($product) === 0 ? 'out_of_stock' : 'low_stock',
                    'status_label' => $quantityFor($product) === 0 ? 'نفد' : 'منخفض',
                ])
                ->values()
                ->all(),
            'movements' => ProductCart::query()
                ->with('product.category')
                ->whereHas('product.stockBalances', fn ($query) => $query->where('store_id', $store->id))
                ->latest('id')
                ->limit(20)
                ->get()
                ->map(fn (ProductCart $productCart): array => [
                    'date' => $productCart->created_at,
                    'product' => $productCart->product?->name,
                    'type' => 'sale',
                    'type_label' => 'خروج (بيع)',
                    'quantity' => -1 * (int) $productCart->count,
                    'by' => 'النظام',
                ])
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function reports(Store $store): array
    {
        $orders = $this->orderQuery($store)->get();
        $products = Product::query()
            ->with('category')
            ->whereHas('stockBalances', fn ($query) => $query->where('store_id', $store->id))
            ->get();

        return [
            'monthly_revenue' => $this->monthlyRevenue($orders, $store),
            'category_sales' => $products
                ->groupBy(fn (Product $product) => $product->category?->name ?? 'غير مصنف')
                ->map(function (Collection $group): array {
                    $soldCount = $group->sum(fn (Product $product) => (int) $product->productCarts()->sum('count'));

                    return [
                        'category' => $group->first()?->category?->name ?? 'غير مصنف',
                        'sold_count' => $soldCount,
                    ];
                })
                ->values()
                ->all(),
            'performance' => [
                'monthly_revenue' => round($orders->sum(fn (Cart $cart) => $this->calculateScopedMerchandiseTotal($cart, $store)[1]), 2),
                'average_order_value' => round((float) $orders->map(fn (Cart $cart) => $this->calculateScopedMerchandiseTotal($cart, $store)[1])->avg(), 2),
                'return_rate' => $orders->isEmpty() ? 0 : round(($orders->filter(fn (Cart $cart) => ApiPresenter::normalizeOrderStatus($cart->status) === 'returned')->count() / max(1, $orders->count())) * 100, 2),
                'customer_satisfaction' => round((float) RateFeedbackProduct::query()
                    ->whereHas('product.stockBalances', fn ($query) => $query->where('store_id', $store->id))
                    ->avg('rate'), 2),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function profile(User $user): array
    {
        $user->loadMissing(['admin', 'customer', 'storeManager.store']);

        return $this->mapUser($user);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function updateProfile(User $user, array $data): array
    {
        $user->forceFill([
            'first_name' => $data['first_name'] ?? $user->first_name,
            'last_name' => $data['last_name'] ?? $user->last_name,
            'email' => $data['email'] ?? $user->email,
            'phone' => $data['phone'] ?? $user->phone,
            'address' => $data['address'] ?? $user->address,
        ])->save();

        return $this->mapUser($user->fresh(['admin', 'customer', 'storeManager.store']));
    }

    public function updatePassword(User $user, string $currentPassword, string $password): void
    {
        app(RevokeUserCredentials::class)->changePassword($user, $password, $currentPassword);
    }

    private function ensureActorRelation(User $user, string $type, string $status): void
    {
        if ($type === 'admin') {
            $user->admin()->firstOrCreate([]);

            return;
        }

        if (in_array($type, ['store-manager', 'online-manager'], true)) {
            $user->storeManager()->updateOrCreate([], ['status' => $status]);

            return;
        }

        $user->customer()->firstOrCreate([]);
    }

    private function normalizeRole(string $role): string
    {
        $normalized = mb_strtolower(trim($role));

        return match ($normalized) {
            'admin', 'أدمن' => 'admin',
            'store-manager', 'store_manager', 'مدير متجر' => 'store-manager',
            'online-manager', 'online_manager', 'مدير المتجر الإلكتروني' => 'online-manager',
            default => 'customers',
        };
    }

    private function assignOnlineStoreManager(User $user): void
    {
        $manager = $user->storeManager()->firstOrFail();
        $onlineStore = Store::query()
            ->where('system_key', 'online-store')
            ->lockForUpdate()
            ->firstOrFail();

        $otherAssignment = Store::query()
            ->where('store_manager_id', $manager->id)
            ->whereKeyNot($onlineStore->id)
            ->exists();

        if ($otherAssignment) {
            throw ValidationException::withMessages(['role' => "Clear this manager's branch before making them the online manager."]);
        }

        if ($onlineStore->store_manager_id && $onlineStore->store_manager_id !== $manager->id) {
            throw ValidationException::withMessages(['role' => 'An online manager is already assigned.']);
        }

        $onlineStore->forceFill([
            'store_manager_id' => $manager->id,
        ])->save();
    }

    private function releaseOnlineStoreManager(User $user): void
    {
        $manager = $user->storeManager()->first();

        if (! $manager) {
            return;
        }

        Store::query()
            ->where('system_key', 'online-store')
            ->where('store_manager_id', $manager->id)
            ->update(['store_manager_id' => null]);
    }

    private function resolveProduct(int $productId, ?Store $store = null): Product
    {
        $product = Product::query()
            ->with('category')
            ->when($store, fn ($query) => $query->with(['stockBalances' => fn ($balances) => $balances->where('store_id', $store->id)]))
            ->find($productId);

        if (! $product) {
            throw new HttpException(404, 'Product not found.');
        }

        return $product;
    }

    /**
     * The catalog-wide category a write names: by id (null clears it), else by
     * name (created under the category page's rules), else the product's current one. A category never carries a location (ADR 0043).
     *
     * @param  array<string, mixed>  $data
     */
    private function resolveCategoryId(array $data, ?Product $product = null): ?int
    {
        if (array_key_exists('category_id', $data)) {
            return $data['category_id'] === null ? null : (int) Category::query()->findOrFail((int) $data['category_id'])->id;
        }

        if (! empty($data['category_name'])) {
            return (int) $this->categoryCreator->findOrCreateByName((string) $data['category_name'])->id;
        }

        return $product?->category_id;
    }

    /** Where a line's snapshot keeps its store id: store_id, or store.id on older lines. */
    private const SNAPSHOT_STORE_ID_PATHS = ['store_id', 'store.id'];

    /** Who delivered an order and its refusal at the door (#297). */
    private const ORDER_OUTCOME_RELATIONS = ['productCarts.returnAcceptances', 'deliveredBy', 'refusal.destinationStore', 'refusal.refusedBy', 'refusal.receivedBy', 'refusal.units'];

    private function orderQuery(?Store $store = null)
    {
        return Cart::query()
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->with(['productCarts.product.category', 'productCarts.allocations.store', 'shipping', 'customer.user', ...self::ORDER_OUTCOME_RELATIONS])
            ->when($store, fn ($query) => $query
                ->whereDoesntHave('productCarts.allocations')
                ->whereHas('productCarts', fn ($lineQuery) => $lineQuery->where(function ($paths) use ($store): void {
                    foreach (self::SNAPSHOT_STORE_ID_PATHS as $path) {
                        $paths->orWhere('product_snapshot->'.str_replace('.', '->', $path), $store->id);
                    }
                })))
            ->orderByRaw('COALESCE(placed_at, created_at) DESC')
            ->latest('id');
    }

    /**
     * Orders placed on or after $since. Seeded and legacy orders have no
     * placed_at, so fall back to created_at like the rest of this service.
     */
    private function placedSince($query, $since)
    {
        return $query->whereRaw('COALESCE(placed_at, created_at) >= ?', [$since]);
    }

    /**
     * @return array{0: float, 1: float, 2: float}
     */
    private function calculateScopedMerchandiseTotal(Cart $cart, ?Store $store = null): array
    {
        $allSubtotal = (float) ($cart->total_price_before_coupon ?: $cart->productCarts->sum('sum_price'));
        $allAfterDiscount = (float) ($cart->total_price_after_coupon ?? $allSubtotal);
        $allDiscount = max(0, $allSubtotal - $allAfterDiscount);

        if (! $store) {
            return [$allSubtotal, $allAfterDiscount, $allDiscount];
        }

        $scopedSubtotal = (float) $cart->productCarts
            ->filter(fn (ProductCart $productCart) => $this->productCartStoreId($productCart) === $store->id)
            ->sum('sum_price');

        $scopedDiscount = $allSubtotal > 0 ? round($allDiscount * ($scopedSubtotal / $allSubtotal), 2) : 0.0;

        return [$scopedSubtotal, max(0, $scopedSubtotal - $scopedDiscount), $scopedDiscount];
    }

    private function productCartStoreId(ProductCart $productCart): ?int
    {
        $snapshotStoreId = collect(self::SNAPSHOT_STORE_ID_PATHS)
            ->map(fn (string $path) => data_get($productCart->product_snapshot, $path))
            ->first(fn ($id): bool => $id !== null);

        // The line's saved store, otherwise none: a category never places a product (ADR 0043).
        return $snapshotStoreId !== null ? (int) $snapshotStoreId : null;
    }

    /**
     * @param  array<int, int>|null  $noDefectRefusals  a list's preloaded counts (#303)
     * @return array<string, mixed>
     */
    private function mapUser(User $user, ?array $noDefectRefusals = null): array
    {
        $store = $user->storeManager?->store;

        return [
            'id' => $user->id,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'full_name' => ApiPresenter::fullName($user->first_name, $user->last_name),
            'email' => $user->email,
            'phone' => $user->phone,
            'address' => $user->address,
            'role' => $user->type,
            'role_label' => ApiPresenter::roleLabel($user->type),
            // stores.manager_id expects this id, not users.id.
            'store_manager_id' => $user->storeManager?->id,
            'status' => ApiPresenter::normalizeUserStatus($user->status ?: $user->storeManager?->status),
            'status_label' => ApiPresenter::userStatusLabel($user->status ?: $user->storeManager?->status),
            'store' => $store ? [
                'id' => $store->id,
                'name' => $store->name,
            ] : null,
            'registered_at' => $user->created_at,
            'last_active_at' => $user->last_active_at,
            // Customers only (#303): staff have no refusals to count.
            'no_defect_refusals' => $user->type === 'customers' ? NoDefectRefusalCounts::of($user->customer?->id, $noDefectRefusals) : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapStore(Store $store): array
    {
        $store->loadMissing(['manager.user', 'products']);
        $ordersCount = $this->orderQuery($store)->count();
        $month = BusinessDay::today()->start->startOfMonth();
        $monthlyRevenue = $this->placedSince($this->orderQuery($store), $month->utc())
            ->whereRaw('COALESCE(placed_at, created_at) < ?', [$month->addMonth()->utc()])
            ->get()
            ->sum(fn (Cart $cart) => $this->calculateScopedMerchandiseTotal($cart, $store)[1]);

        return [
            'id' => $store->id,
            'name' => $store->name,
            'description' => $store->description,
            'email' => $store->email,
            'phone' => $store->phone,
            'landline' => $store->landline,
            'address' => $store->address,
            'has_location' => $store->lat !== null && $store->lng !== null,
            'visit' => [...$store->only(Store::VISIT_FIELDS), ...$store->openingHours()],
            'status' => ApiPresenter::normalizeStoreStatus($store->status),
            'status_label' => ApiPresenter::storeStatusLabel($store->status),
            'manager' => $store->manager?->user ? [
                'id' => $store->manager->user->id,
                'store_manager_id' => $store->manager->id,
                'name' => ApiPresenter::fullName($store->manager->user->first_name, $store->manager->user->last_name),
                'email' => $store->manager->user->email,
            ] : null,
            'products_count' => $store->products->count(),
            'orders_count' => $ordersCount,
            'monthly_revenue' => round($monthlyRevenue, 2),
            'employees_count' => $store->manager ? 1 : 0,
            'created_at' => $store->created_at,
            'updated_at' => $store->updated_at,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapProduct(Product $product, ?Store $inventoryStore = null): array
    {
        $product->loadMissing(['category', 'productImages']);

        return [
            'id' => $product->id,
            'name' => $product->name,
            // What staff wrote; the form never shows the automatic translation as theirs.
            'name_en' => $product->name_en,
            'max_quantity_per_order' => $product->max_quantity_per_order,
            'english_name' => $product->english_name,
            'details' => $product->details,
            'image' => $product->image,
            'images' => $product->images,
            'qr_enabled' => (bool) $product->qr_enabled,
            'qr_code' => $product->qr_code,
            'price' => (float) ($product->new_price ?? $product->old_price ?? 0),
            'old_price' => $product->old_price,
            'new_price' => $product->new_price,
            ...($inventoryStore ? ['has_site_balance' => $product->stockBalances->isNotEmpty()] : []),
            'stock' => $inventoryStore
                ? (int) ($product->stockBalances->first()?->quantity ?? 0)
                : (int) $product->amount,
            'status' => ApiPresenter::normalizeProductStatus($product->status),
            'status_label' => ApiPresenter::productStatusLabel($product->status),
            'rating' => (float) ($product->average_rate ?? 0),
            'review_count' => $product->rateFeedbackProducts()->count(),
            'category' => $product->category ? [
                'id' => $product->category->id,
                'name' => $product->category->name,
                'name_en' => $product->category->name_en,
            ] : null,
            // The English QR label prints it, as it prints `english_name` (#375).
            'category_english_name' => $product->category?->english_name,
            'created_at' => $product->created_at,
            'updated_at' => $product->updated_at,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    /**
     * @param  array<int, int>|null  $noDefectRefusals  a list's preloaded counts (#303)
     */
    private function mapOrder(Cart $cart, ?Store $store = null, ?array $noDefectRefusals = null): array
    {
        [$subtotal, $merchandiseTotal, $discount] = $this->calculateScopedMerchandiseTotal($cart, $store);
        $customerShippingCost = (float) ($cart->shipping?->shipping_fee ?? 0);
        $customerWrappingCost = OrderTotals::legacyWrappingCost($cart->shipping?->wrapping_type);
        $shippingCost = $store ? 0.0 : $customerShippingCost;
        $wrappingCost = $store ? 0.0 : $customerWrappingCost;
        $items = $cart->productCarts
            ->filter(fn (ProductCart $productCart) => ! $store || $this->productCartStoreId($productCart) === $store->id)
            ->values();
        $stores = $cart->productCarts
            ->map(fn (ProductCart $productCart): ?array => $productCart->product_snapshot['store'] ?? null)
            ->filter()
            ->unique('id')
            ->values();
        $customerName = ApiPresenter::fullName($cart->customer?->user?->first_name, $cart->customer?->user?->last_name);

        return [
            'id' => $cart->id,
            'order_number' => ApiPresenter::orderNumber($cart),
            'store' => $store?->name ?? match ($stores->count()) {
                0 => null,
                1 => $stores->first()['name'],
                default => 'متعدد',
            },
            'stores' => $stores->all(),
            'customer' => $customerName,
            'email' => $cart->customer?->user?->email,
            'products_count' => $items->count(),
            'items_count' => (int) $items->sum('count'),
            'amount' => round($merchandiseTotal + $shippingCost + $wrappingCost, 2),
            'wrapping_fee' => $wrappingCost,
            'order_total' => round($this->calculateScopedMerchandiseTotal($cart)[1] + $customerShippingCost + $customerWrappingCost, 2),
            'subtotal' => round($subtotal, 2),
            'discount' => round($discount, 2),
            ...ApiPresenter::paymentMethod($cart->payment_method),
            'status' => ApiPresenter::normalizeOrderStatus($cart->status),
            'status_label' => ApiPresenter::orderStatusLabel($cart->status),
            'date' => $cart->placed_at ?? $cart->created_at,
            'delivered_at' => $cart->completed_at,
            'delivered_by' => OrderRefusalService::person($cart->deliveredBy),
            'refusal' => $this->orderRefusals->mapRefusal($cart->refusal),
            // The admin's count (#303, #194); a branch manager's scoped view does not show it.
            'customer_no_defect_refusals' => $store ? null : NoDefectRefusalCounts::of($cart->customer_id, $noDefectRefusals),
            'is_domestic' => DomesticDelivery::includes($cart),
            // «تم التسليم» follows the online rule on an online order; a legacy order has no shipped_at rule.
            'can_deliver' => ApiPresenter::normalizeOrderStatus($cart->status) === 'shipped'
                && ($cart->shipped_at !== null || $cart->productCarts->every(fn (ProductCart $line): bool => $line->allocations->isEmpty())),
            'shipping' => ApiPresenter::mapShipping($cart->shipping),
            'items' => $items
                ->map(fn (ProductCart $productCart) => [
                    'product_id' => $productCart->product_id,
                    'product_name' => $productCart->product_snapshot['name'] ?? $productCart->product?->name,
                    'store' => $productCart->product_snapshot['store']['name'] ?? null,
                    'quantity' => (int) $productCart->count,
                    'returned_ordinals' => $productCart->returnedOrdinals(),
                    'price' => (float) ($productCart->sum_price ?? 0),
                    // Where the line's pieces come from, so a split line names each source with its count.
                    'sources' => $store ? [] : $productCart->allocations
                        ->reject(fn ($allocation): bool => $allocation->fulfillment_status === 'replaced')
                        ->sortBy('id')
                        ->groupBy('store_id')
                        ->map(fn ($group): array => [
                            'name' => $group->first()->store?->name,
                            'quantity' => (int) $group->sum('quantity'),
                        ])
                        ->values()
                        ->all(),
                ])
                ->values()
                ->all(),
            'created_at' => $cart->created_at,
            'updated_at' => $cart->updated_at,
        ];
    }

    /**
     * @param  Coupon|SpecialCoupon  $coupon
     * @return array<string, mixed>
     */
    private function mapCoupon(object $coupon, string $audience): array
    {
        return [
            'id' => $coupon->id,
            'resource_type' => $audience,
            'name' => $coupon->name,
            'code' => $coupon->code,
            'type' => $coupon->type,
            'value' => (float) $coupon->value,
            'audience' => $audience,
            'customer_ids' => $audience === 'vip' ? [$coupon->customer_id] : [],
            'customers' => $audience === 'vip' && $coupon->customer?->user ? [[
                'id' => $coupon->customer_id,
                'name' => ApiPresenter::fullName($coupon->customer->user->first_name, $coupon->customer->user->last_name),
            ]] : [],
            'is_active' => (bool) $coupon->is_active,
            'created_at' => $coupon->created_at,
            'updated_at' => $coupon->updated_at,
        ];
    }

    /** A contact's optional store address cannot override its conversation's audience. */
    private function visibleContacts(?Store $store): Builder
    {
        $contacts = ContactUs::query()->with(['customer.user', 'store']);
        if (! $store) {
            return $contacts;
        }

        return $contacts->where('store_id', $store->id)
            ->whereNotIn('id', Conversation::query()
                ->select('contact_us_id')
                ->whereNotNull('contact_us_id')
                ->whereIn('linked_type', SupportConversationService::ADMIN_ONLY_LINKED_TYPES));
    }

    private function messageItems(?Store $store = null): Collection
    {
        return $this->visibleContacts($store)
            ->latest('id')
            ->get()
            ->map(fn (ContactUs $contactUs): array => $this->mapMessage($contactUs))
            ->sortByDesc('date')
            ->values();
    }

    /**
     * @return array<string, mixed>
     */
    private function mapMessage(ContactUs $message): array
    {
        $customerName = ApiPresenter::fullName($message->customer?->user?->first_name, $message->customer?->user?->last_name);

        return [
            'id' => $message->id,
            'kind' => 'contact',
            'type_key' => 'inquiry',
            'type' => ApiPresenter::messageTypeLabel('inquiry'),
            'sender' => $customerName ?: 'عميل',
            'subject' => $message->subject ?: 'بدون عنوان',
            'preview' => $message->message ?: $message->description,
            'store_id' => $message->store_id,
            'store' => $message->store?->name,
            'status' => ApiPresenter::normalizeMessageStatus($message->status),
            'status_label' => ApiPresenter::messageStatusLabel($message->status),
            'unread' => ! (bool) $message->is_read,
            'urgent' => false,
            'reply' => $message->reply,
            'date' => $message->created_at,
            'updated_at' => $message->updated_at,
        ];
    }

    /** `{kind}` is `contact`; any other kind, `special-order` included, is not found. */
    private function resolveMessageModel(string $kind, int $messageId, ?Store $store = null): ContactUs
    {
        $message = $kind === 'contact'
            ? $this->visibleContacts($store)->find($messageId)
            : null;

        if (! $message) {
            throw new HttpException(404, 'Message not found.');
        }

        return $message;
    }

    private function reviewItems(?Store $store = null): Collection
    {
        $productReviews = RateFeedbackProduct::query()
            ->with($this->reviewRelations('product'))
            ->when($store, fn ($query) => $query->whereHas('product.stockBalances', fn ($balanceQuery) => $balanceQuery->where('store_id', $store->id)))
            ->latest('id')
            ->get();
        $productLinks = $this->reviewLinks('product', $productReviews->modelKeys());
        $productReviews = $productReviews->map(fn (RateFeedbackProduct $review): array => $this->mapProductReview($review, $productLinks));

        if ($store) {
            return $productReviews;
        }

        $generalReviews = RateFeedback::query()
            ->with($this->reviewRelations('customer'))
            ->latest('id')
            ->get();
        $generalLinks = $this->reviewLinks('customer', $generalReviews->modelKeys());
        $generalReviews = $generalReviews->map(fn (RateFeedback $review): array => $this->mapGeneralReview($review, $generalLinks));

        return $productReviews->concat($generalReviews)->sortByDesc('date')->values();
    }

    /**
     * @return array<string, mixed>
     */
    private function mapProductReview(RateFeedbackProduct $review, ?array $links = null): array
    {
        // A review without a customer account or a product sends null: the
        // staff screens name it in their own language.
        return [
            'id' => $review->id,
            'source' => 'product',
            'customer' => ApiPresenter::fullName($review->customer?->user?->first_name, $review->customer?->user?->last_name) ?: null,
            'email' => $review->customer?->user?->email,
            'product' => $review->product?->name,
            'rating' => (int) ($review->rate ?? 0),
            'text' => $review->feedback,
            'date' => $review->created_at,
            ...$this->reviewModerationFields($review, $links ?? $this->reviewLinks('product', [$review->id])),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapGeneralReview(RateFeedback $review, ?array $links = null): array
    {
        return [
            'id' => $review->id,
            'source' => 'customer',
            'customer' => ApiPresenter::fullName($review->customer?->user?->first_name, $review->customer?->user?->last_name) ?: null,
            'email' => $review->customer?->user?->email,
            'product' => null,
            'rating' => (int) ($review->rate ?? 0),
            'text' => $review->feedback,
            'date' => $review->created_at,
            ...$this->reviewModerationFields($review, $links ?? $this->reviewLinks('customer', [$review->id])),
        ];
    }

    /**
     * For each review: when its customer last edited it, and the newest support conversation staff linked to it.
     *
     * @param  list<int>  $reviewIds
     * @return array{edited: array<int, string>, conversations: array<int, array{id: int, status: string, last_message_at: string|null}>}
     */
    private function reviewLinks(string $source, array $reviewIds): array
    {
        if ($reviewIds === []) {
            return ['edited' => [], 'conversations' => []];
        }

        $edited = ReviewModerationEvent::query()
            ->where('review_type', $source === 'product' ? 'product' : 'store')
            ->whereIn('review_id', $reviewIds)
            ->where('action', 'customer_edit')
            ->groupBy('review_id')
            ->selectRaw('review_id, MAX(created_at) as edited_at')
            ->pluck('edited_at', 'review_id')
            ->map(fn ($at): string => Carbon::parse($at)->toIso8601String())
            ->all();

        $conversations = Conversation::query()
            ->where('linked_type', $source === 'product' ? 'product_review' : 'store_rating')
            ->whereIn('linked_id', $reviewIds)
            ->orderBy('id')
            ->get(['id', 'linked_id', 'status', 'last_message_at'])
            ->keyBy('linked_id')
            ->map(fn (Conversation $conversation): array => [
                'id' => (int) $conversation->id,
                'status' => (string) $conversation->status,
                'last_message_at' => $conversation->last_message_at?->toIso8601String(),
            ])
            ->all();

        return ['edited' => $edited, 'conversations' => $conversations];
    }

    /**
     * The status customers see, the 72-hour deadline and the last staff decision (ADR 0031).
     *
     * @return array<string, mixed>
     */
    private function reviewModerationFields(RateFeedback|RateFeedbackProduct $review, array $links): array
    {
        $status = ReviewVisibility::effectiveStatus($review);
        $storedStatus = ApiPresenter::normalizeReviewStatus($review->status);

        return [
            'status' => $status,
            'status_label' => ApiPresenter::reviewStatusLabel($status),
            'submitted_at' => ReviewVisibility::submittedAt($review)?->toIso8601String(),
            'auto_published' => ReviewVisibility::autoPublished($review),
            'decision_due_at' => ReviewVisibility::decisionDueAt($review)?->toIso8601String(),
            'auto_publish_at' => ReviewVisibility::autoPublishAt($review)?->toIso8601String(),
            'overdue' => ReviewVisibility::overdue($review),
            'moderation' => $review->moderated_at ? [
                'action' => $this->moderationAction($storedStatus),
                'reason' => $review->moderation_reason,
                'by' => $review->moderator ? ApiPresenter::fullName($review->moderator->first_name, $review->moderator->last_name) : null,
                'at' => $review->moderated_at->toIso8601String(),
            ] : null,
            'public_reply' => filled($review->public_reply) ? [
                'text' => $review->public_reply,
                'by' => $review->publicReplier ? ApiPresenter::fullName($review->publicReplier->first_name, $review->publicReplier->last_name) : null,
                'at' => $review->public_reply_at?->toIso8601String(),
            ] : null,
            'customer_user_id' => $review->customer?->user_id,
            'edited_at' => $links['edited'][$review->getKey()] ?? null,
            'support_conversation' => $links['conversations'][$review->getKey()] ?? null,
            // Emotion analysis is the Admin's and the online manager's only (ADR 0033); store-scoped lists drop it.
            'analysis' => ReviewAnalysis::present($review),
        ];
    }

    /**
     * A branch manager never sees emotion analysis (decision #94).
     *
     * @param  array<string, mixed>  $review
     * @return array<string, mixed>
     */
    private function withoutAnalysis(array $review): array
    {
        unset($review['analysis']);

        return $review;
    }

    private function moderationAction(string $status): string
    {
        return match ($status) {
            'rejected' => 'hidden',
            'published' => 'published',
            default => 'returned_to_review',
        };
    }

    /**
     * @return list<string>
     */
    private function reviewRelations(string $source): array
    {
        return $source === 'product'
            ? ['product', 'customer.user', 'moderator', 'publicReplier']
            : ['customer.user', 'moderator', 'publicReplier'];
    }

    private function findReview(string $source, int $reviewId, ?Store $store = null): RateFeedback|RateFeedbackProduct
    {
        $review = match ($source) {
            'customer' => $store ? null : RateFeedback::query()->with($this->reviewRelations($source))->find($reviewId),
            'product' => RateFeedbackProduct::query()->with($this->reviewRelations($source))->find($reviewId),
            default => null,
        };

        if (! $review || ($store && ! $review->product?->stockBalances()->where('store_id', $store->id)->exists())) {
            throw new HttpException(404, 'Review not found.');
        }

        return $review;
    }

    /**
     * @return array<string, mixed>
     */
    private function mapReview(string $source, RateFeedback|RateFeedbackProduct $review): array
    {
        return $source === 'product' ? $this->mapProductReview($review) : $this->mapGeneralReview($review);
    }

    /**
     * @return array<string, mixed>
     */
    private function mapNotification(SystemNotification $notification): array
    {
        return [
            'id' => $notification->id,
            'type' => $notification->type,
            'type_label' => ApiPresenter::notificationTypeLabel($notification->type),
            'title' => $notification->title,
            'description' => $notification->description,
            ...($notification->translation ? ['translation' => $notification->translation] : []),
            'timestamp' => $notification->created_at,
            'read' => (bool) $notification->is_read,
            'link' => $notification->link,
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function topProducts(?Store $store = null): Collection
    {
        return Product::query()
            ->with(['category'])
            ->withSum(['productCarts as sold_count' => fn ($lines) => $lines->whereDoesntHave(
                'cart',
                fn ($cart) => $cart->whereIn('status', ApiPresenter::orderStatusAliases(['refused'])),
            )], 'count')
            ->when($store, fn ($query) => $query->whereHas('stockBalances', fn ($balanceQuery) => $balanceQuery->where('store_id', $store->id)))
            ->orderByDesc('sold_count')
            ->limit(10)
            ->get()
            ->map(fn (Product $product): array => [
                'id' => $product->id,
                'name' => $product->name,
                'store' => null,
                'sold_count' => (int) ($product->sold_count ?? 0),
                'rating' => (float) ($product->average_rate ?? 0),
            ]);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function salesLastDays(int $days, BusinessDay $today, ?Store $store = null): array
    {
        $orders = $this->placedSince($this->orderQuery($store), $today->start->subDays($days - 1)->utc())
            ->get()
            ->groupBy(fn (Cart $cart) => $this->orderDay($cart)?->date());

        return collect(range($days - 1, 0))
            ->map(function (int $offset) use ($orders, $store, $today): array {
                $day = $today->start->subDays($offset);
                $total = $orders->get($day->toDateString(), collect())
                    ->sum(fn (Cart $cart) => $this->calculateScopedMerchandiseTotal($cart, $store)[1]);

                return [
                    'date' => $day->toDateString(),
                    'day_label' => $day->translatedFormat('D'),
                    'total' => round($total, 2),
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function monthlyRevenue(Collection $orders, ?Store $store = null): array
    {
        $currentMonth = BusinessDay::today()->start->startOfMonth();
        $byMonth = $this->withoutRefused($orders)->groupBy(fn (Cart $cart) => $this->orderDay($cart)?->start->format('Y-m'));

        return collect(range(11, 0))
            ->map(function (int $offset) use ($byMonth, $store, $currentMonth): array {
                $month = $currentMonth->subMonths($offset);
                $total = $byMonth->get($month->format('Y-m'), collect())
                    ->sum(fn (Cart $cart) => $this->calculateScopedMerchandiseTotal($cart, $store)[1]);

                return [
                    'month' => $month->format('Y-m'),
                    'label' => $month->translatedFormat('M'),
                    'total' => round($total, 2),
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function ordersByStatus(Collection $orders): array
    {
        return $orders
            ->groupBy(fn (Cart $cart) => ApiPresenter::normalizeOrderStatus($cart->status))
            ->map(function (Collection $group, string $status): array {
                return [
                    'status' => $status,
                    'status_label' => ApiPresenter::orderStatusLabel($status),
                    'count' => $group->count(),
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function recentActivities(): array
    {
        $activities = collect();

        User::query()->latest('id')->limit(5)->get()->each(function (User $user) use ($activities): void {
            $activities->push([
                'time' => $user->created_at,
                'user' => ApiPresenter::fullName($user->first_name, $user->last_name),
                'role' => ApiPresenter::roleLabel($user->type),
                'action' => 'إنشاء مستخدم',
                'details' => $user->email,
            ]);
        });

        Cart::query()->where('status', '!=', 'in-progres')->latest('id')->limit(5)->get()->each(function (Cart $cart) use ($activities): void {
            $activities->push([
                'time' => $cart->placed_at ?? $cart->created_at,
                'user' => ApiPresenter::fullName($cart->customer?->user?->first_name, $cart->customer?->user?->last_name),
                'role' => 'طلب',
                'action' => 'إنشاء طلب',
                'details' => ApiPresenter::orderNumber($cart),
            ]);
        });

        ContactUs::query()->latest('id')->limit(5)->get()->each(function (ContactUs $contactUs) use ($activities): void {
            $activities->push([
                'time' => $contactUs->created_at,
                'user' => ApiPresenter::fullName($contactUs->customer?->user?->first_name, $contactUs->customer?->user?->last_name),
                'role' => 'رسالة',
                'action' => 'رسالة جديدة',
                'details' => $contactUs->subject,
            ]);
        });

        return $activities
            ->sortByDesc('time')
            ->take(10)
            ->values()
            ->all();
    }

    /**
     * A refused parcel is not a sale (#194, ADR 0044), and nothing was paid for it to refund.
     *
     * @param  Collection<int, Cart>  $orders
     * @return Collection<int, Cart>
     */
    private function withoutRefused(Collection $orders): Collection
    {
        return $orders->reject(fn (Cart $cart): bool => ApiPresenter::normalizeOrderStatus($cart->status) === 'refused')->values();
    }

    /**
     * @return array<string, mixed>
     */
    private function mapTransaction(Cart $cart): array
    {
        $status = ApiPresenter::normalizeOrderStatus($cart->status);
        $type = in_array($status, ['cancelled', 'returned'], true) ? 'استرداد' : 'دفعة';
        $transactionStatus = match ($status) {
            'completed', 'shipped' => 'مكتملة',
            'cancelled', 'returned' => 'فاشلة',
            default => 'معلقة',
        };

        return [
            'id' => $cart->id,
            'transaction_number' => 'TXN-'.str_pad((string) $cart->id, 6, '0', STR_PAD_LEFT),
            'type' => $type,
            'amount' => round($this->calculateScopedMerchandiseTotal($cart)[1], 2),
            'payment_method' => ApiPresenter::paymentMethodLabel($cart->payment_method),
            'order_id' => $cart->id,
            'customer' => ApiPresenter::fullName($cart->customer?->user?->first_name, $cart->customer?->user?->last_name),
            'store' => $cart->productCarts->first()?->product_snapshot['store']['name'] ?? null,
            'date' => $cart->placed_at ?? $cart->created_at,
            'status' => $transactionStatus,
        ];
    }
}
