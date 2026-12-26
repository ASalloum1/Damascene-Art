<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Concerns\ManagesCoupons;
use App\Http\Controllers\Concerns\ManagesReviews;
use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Http\Requests\DailyLogRequest;
use App\Models\Store;
use App\Rules\UniqueEmail;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\DailyStockLogService;
use App\Services\backoffice\DashboardService;
use App\Services\backoffice\ProductRequestService;
use App\Services\backoffice\RestockReviewService;
use App\Services\online\OnlineInventoryService;
use App\Services\online\OnlineOrderFulfillmentService;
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

    public function receiveBranchSettlement(Request $request, int $settlement): JsonResponse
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

    public function releaseBranchSettlementShortfall(Request $request, int $settlement): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $settlement): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'amount' => ['required', 'numeric', 'gt:0', 'decimal:0,2'],
                'reason' => ['required', 'string', 'max:1000'],
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);

            $result = $this->branchSettlementService->releaseShortfall($request->user(), $settlement, $data);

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

    public function storeUser(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'first_name' => ['required', 'string', 'max:255'],
                'last_name' => ['required', 'string', 'max:255'],
                'email' => ['required', 'email', 'max:255', new UniqueEmail],
                'password' => CustomerAccountRequest::NEW_PASSWORD,
                'phone' => ['nullable', 'string', 'max:255'],
                'address' => ['nullable', 'string'],
                'role' => ['required', 'string', 'in:admin,store-manager,online-manager,customers'],
                'status' => ['required', 'string', 'in:active,disabled'],
                // A branch only: never the Online store or the central warehouse (ADR 0006).
                'store_id' => ['nullable', 'integer', Rule::exists('stores', 'id')->where('kind', 'physical')],
            ]);

            return [
                'user' => $this->backofficeService->createUser($data),
            ];
        }, 'User created successfully.', 'Unable to create user right now.', 201);
    }

    public function showUser(int $user): JsonResponse
    {
        return $this->respond(fn (): array => [
            'user' => $this->backofficeService->showUser($user),
        ], 'User retrieved successfully.', 'Unable to retrieve user right now.');
    }

    public function updateUser(Request $request, int $user): JsonResponse
    {
        return $this->respond(function () use ($request, $user): array {
            $data = $this->validateApiRequest($request, [
                'first_name' => ['sometimes', 'string', 'max:255'],
                'last_name' => ['sometimes', 'string', 'max:255'],
                'email' => ['sometimes', CustomerAccountRequest::NO_NUL_BYTE, 'email', 'max:255', new UniqueEmail($user)],
                'phone' => ['sometimes', 'nullable', 'string', 'max:255'],
                'address' => ['sometimes', 'nullable', 'string'],
                'role' => ['sometimes', 'string', 'in:admin,store-manager,online-manager,customers'],
                'status' => ['sometimes', 'string', 'in:active,disabled'],
                'store_id' => ['sometimes', 'nullable', 'integer', Rule::exists('stores', 'id')->where('kind', 'physical')],
            ]);

            return [
                'user' => $this->backofficeService->updateUser($user, $data),
            ];
        }, 'User updated successfully.', 'Unable to update user right now.');
    }

    public function updateUserStatus(Request $request, int $user): JsonResponse
    {
        return $this->respond(function () use ($request, $user): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'in:active,disabled'],
            ]);

            return [
                'user' => $this->backofficeService->updateUserStatus($user, $data['status']),
            ];
        }, 'User status updated successfully.', 'Unable to update user status right now.');
    }

    public function resetUserPassword(Request $request, int $user): JsonResponse
    {
        return $this->respond(function () use ($request, $user): array {
            $data = $this->validateApiRequest($request, [
                'password' => CustomerAccountRequest::NEW_PASSWORD,
            ]);

            $this->backofficeService->resetUserPassword($user, $data['password']);

            return [];
        }, 'User password reset successfully.', 'Unable to reset user password right now.');
    }

    public function stores(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'stores' => $this->backofficeService->stores(),
        ], 'Stores retrieved successfully.', 'Unable to retrieve stores right now.');
    }

    public function storeStore(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'name' => ['required', 'string', 'max:255'],
                'description' => ['nullable', 'string'],
                'manager_id' => ['required', 'integer', 'exists:store_managers,id'],
                ...$this->visitRules($request, Store::DEFAULT_HOURS),
                'email' => ['nullable', 'email', 'max:255'],
                'phone' => ['nullable', 'string', 'max:255'],
                'landline' => ['nullable', 'string', 'max:255'],
                'address' => ['nullable', 'string'],
                'status' => ['required', 'string', 'in:active,disabled'],
            ], $this->visitMessages($request));

            return [
                'store' => $this->backofficeService->createStore($data),
            ];
        }, 'Store created successfully.', 'Unable to create store right now.', 201);
    }

    public function showStore(int $store): JsonResponse
    {
        return $this->respond(fn (): array => [
            'store' => $this->backofficeService->showStore($store),
        ], 'Store retrieved successfully.', 'Unable to retrieve store right now.');
    }

    public function updateStore(Request $request, int $store): JsonResponse
    {
        return $this->respond(function () use ($request, $store): array {
            $data = $this->validateApiRequest($request, [
                'name' => ['sometimes', 'string', 'max:255'],
                'description' => ['sometimes', 'nullable', 'string'],
                'manager_id' => ['sometimes', 'integer', 'exists:store_managers,id'],
                ...$this->visitRules($request, $this->storedHours($store)),
                'email' => ['sometimes', 'nullable', 'email', 'max:255'],
                'phone' => ['sometimes', 'nullable', 'string', 'max:255'],
                'landline' => ['sometimes', 'nullable', 'string', 'max:255'],
                'address' => ['sometimes', 'nullable', 'string'],
                'status' => ['sometimes', 'string', 'in:active,disabled'],
            ], $this->visitMessages($request));

            return [
                'store' => $this->backofficeService->updateStore($store, $data),
            ];
        }, 'Store updated successfully.', 'Unable to update store right now.');
    }

    /** A missing branch keeps the defaults here; the service then answers 404. */
    private function storedHours(int $storeId): array
    {
        return Store::query()->where('kind', 'physical')->find($storeId)?->openingHours() ?? Store::DEFAULT_HOURS;
    }

    /**
     * @param  array{opens: string, closes: string}  $hours  the times a partial edit leaves as they are
     */
    private function visitRules(Request $request, array $hours): array
    {
        // Checked with the other fields, so one rejection lists every error (#368). Each time's format is its own rule.
        $order = /** `closes` is later than `opens`. */ function (string $attribute, mixed $visit, \Closure $fail) use ($request, $hours): void {
            $time = fn (mixed $value): bool => is_string($value) && preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $value) === 1;
            $opens = is_array($visit) && array_key_exists('opens', $visit) ? $visit['opens'] : $hours['opens'];
            $closes = is_array($visit) && array_key_exists('closes', $visit) ? $visit['closes'] : $hours['closes'];
            if ($time($opens) && $time($closes) && $closes <= $opens) {
                $fail('visit.closes', BackofficeService::closesBeforeOpensMessage($request));
            }
        };

        return [
            'visit' => ['array:'.implode(',', Store::VISIT_FIELDS), $order],
            'visit.lat' => ['bail', 'present_with:visit.lng', 'required_with:visit.lng', 'nullable', 'numeric', 'between:-90,90'],
            'visit.lng' => ['bail', 'present_with:visit.lat', 'required_with:visit.lat', 'nullable', 'numeric', 'between:-180,180'],
            'visit.opens' => ['date_format:H:i'],
            'visit.closes' => ['date_format:H:i'],
            'visit.off' => ['bail', 'list', 'max:6', /** Different days, from 0 (Sunday) to 6. */ function ($attribute, $days, $fail) use ($request) {
                $remaining = range(0, 6);
                foreach ($days as $day) {
                    if (! is_int($day) || ! isset($remaining[$day])) {
                        $fail($this->visitMessages($request)['visit.off']);
                        break;
                    }
                    unset($remaining[$day]);
                }
            }],
            'visit.name_en' => ['nullable', 'string', 'max:255'],
            'visit.address_en' => ['nullable', 'string'],
            'visit.description_en' => ['nullable', 'string'],
        ];
    }

    private function visitMessages(Request $request): array
    {
        $ar = $request->getPreferredLanguage(['en', 'ar']) === 'ar';

        return [
            'visit.array' => $ar ? 'تحقق من بيانات زيارة الفرع.' : 'Check the branch visit fields.',
            'visit.lat' => $ar ? 'أدخل خط العرض بين -90 و90 مع خط الطول.' : 'Enter latitude from -90 to 90 with longitude.',
            'visit.lng' => $ar ? 'أدخل خط الطول بين -180 و180 مع خط العرض.' : 'Enter longitude from -180 to 180 with latitude.',
            'visit.opens' => $ar ? 'حدّد وقت فتح صالحاً.' : 'Enter a valid opening time.',
            'visit.closes' => $ar ? 'حدّد وقت إغلاق صالحاً.' : 'Enter a valid closing time.',
            'visit.off' => $ar ? 'اختر أيام عطلة مختلفة واترك يوم عمل واحداً على الأقل.' : 'Choose distinct weekdays and keep at least one working day.',
            'visit.name_en' => $ar ? 'أدخل اسماً لا يتجاوز 255 حرفاً.' : 'Enter a name of up to 255 characters.',
            'visit.address_en' => $ar ? 'أدخل العنوان كنص.' : 'Enter the address as text.',
            'visit.description_en' => $ar ? 'أدخل الوصف كنص.' : 'Enter the description as text.',
        ];
    }

    public function updateStoreStatus(Request $request, int $store): JsonResponse
    {
        return $this->respond(function () use ($request, $store): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'in:active,disabled'],
            ]);

            return [
                'store' => $this->backofficeService->updateStoreStatus($store, $data['status']),
            ];
        }, 'Store status updated successfully.', 'Unable to update store status right now.');
    }

    public function warehouseAllowances(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'products' => $this->onlineInventoryService->warehouseAllowances(),
        ], 'Warehouse allowances retrieved successfully.', 'Unable to retrieve warehouse allowances right now.');
    }

    public function updateWarehouseAllowance(Request $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $this->validateApiRequest($request, [
                'quantity' => ['required', 'integer', 'min:0'],
            ]);

            return [
                'allowance' => $this->onlineInventoryService->setWarehouseAllowance($product, (int) $data['quantity']),
            ];
        }, 'Warehouse allowance updated successfully.', 'Unable to update warehouse allowance right now.');
    }

    public function updateWarehouseAllowances(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'grants' => ['required', 'array', 'list', 'min:1', 'max:500'],
                'grants.*.product_id' => ['required', 'integer', 'distinct'],
                'grants.*.quantity' => ['required', 'integer', 'min:0'],
            ]);

            return [
                'results' => $this->onlineInventoryService->setWarehouseAllowances($data['grants']),
            ];
        }, 'Warehouse allowances processed.', 'Unable to update warehouse allowances right now.');
    }

    public function products(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'products' => $this->backofficeService->products($request->query()),
        ], 'Products retrieved successfully.', 'Unable to retrieve products right now.');
    }

    public function storeProduct(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'name' => ['required', 'string', 'max:255'],
                // Optional; without it the queue translates the Arabic name (ADR 0038).
                'name_en' => ProductNameTranslator::englishNameRules(),
                'max_quantity_per_order' => BackofficeService::orderLimitRules(),
                // Optional: the stock's location (ADR 0043). Without it the quantity stays legacy stock.
                'store_id' => ['nullable', 'integer', 'exists:stores,id'],
                'category_id' => ['nullable', 'integer', 'exists:categories,id'],
                'category_name' => ['nullable', 'string', 'max:255'],
                'price' => ['nullable', 'numeric', 'min:0'],
                'old_price' => ['nullable', 'numeric', 'min:0'],
                'new_price' => ['nullable', 'numeric', 'min:0'],
                'quantity' => ['nullable', 'integer', 'min:0'],
                'amount' => ['nullable', 'integer', 'min:0'],
                // The gallery is the source; products.image only mirrors its primary.
                'image' => ['prohibited'],
                'images' => ['sometimes', 'array', 'min:1', 'max:5'],
                'images.*' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
                'status' => ['nullable', 'string', 'max:255'],
                'average_rate' => ['nullable', 'numeric', 'min:0'],
            ]);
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

    public function updateProduct(Request $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $this->validateApiRequest($request, [
                'name' => ['sometimes', 'string', 'max:255'],
                'name_en' => ['sometimes', ...ProductNameTranslator::englishNameRules()],
                'details_en' => ['sometimes', 'nullable', 'string', 'max:10000'],
                'max_quantity_per_order' => BackofficeService::orderLimitRules($product),
                'details' => ['sometimes', 'nullable', 'string', 'max:10000'],
                // Stock moves through intake and transfers, never a card edit (ADR 0043).
                'store_id' => ['prohibited'],
                'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
                'category_name' => ['sometimes', 'nullable', 'string', 'max:255'],
                'price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
                'old_price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
                'new_price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
                'quantity' => ['sometimes', 'nullable', 'integer', 'min:0'],
                'amount' => ['sometimes', 'nullable', 'integer', 'min:0'],
                // The gallery routes own the primary; products.image is only its mirror.
                'image' => ['prohibited'],
                'images' => ['sometimes', 'array', 'min:1', 'max:5'],
                'images.*' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
                'status' => ['sometimes', 'nullable', 'string', 'max:255'],
                'average_rate' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            ]);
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

    public function updateOnlineSourceStatus(Request $request, int $store): JsonResponse
    {
        return $this->respond(function () use ($request, $store): array {
            $data = $this->validateApiRequest($request, ['enabled' => ['required', 'boolean']]);

            return ['source' => $this->onlineInventoryService->setSourceEnabled($store, (bool) $data['enabled'])];
        }, 'Source status updated successfully.', 'Unable to update source status right now.');
    }

    public function updateOnlineSourceOrder(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'store_ids' => ['required', 'array', 'min:1'],
                'store_ids.*' => ['required', 'integer', 'distinct', 'exists:stores,id'],
            ]);

            return ['sources' => $this->onlineInventoryService->setSourceOrder($data['store_ids'])];
        }, 'Source order updated successfully.', 'Unable to update source order right now.');
    }

    public function updateProductOnlineSource(Request $request, int $product, int $store): JsonResponse
    {
        return $this->respond(function () use ($request, $product, $store): array {
            $data = $this->validateApiRequest($request, ['visible' => ['required', 'boolean']]);

            return ['source' => $this->onlineInventoryService->setProductSourceVisible($product, $store, (bool) $data['visible'])];
        }, 'Product source updated successfully.', 'Unable to update product source right now.');
    }

    public function updateProductOnlineVisibility(Request $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $this->validateApiRequest($request, ['visible' => ['required', 'boolean']]);

            return ['product' => $this->onlineInventoryService->setProductOnlineVisible($product, (bool) $data['visible'])];
        }, 'Product online visibility updated successfully.', 'Unable to update product visibility right now.');
    }

    public function updateProductStatus(Request $request, int $product): JsonResponse
    {
        return $this->respond(function () use ($request, $product): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'max:255'],
            ]);

            return [
                'product' => $this->backofficeService->updateProductStatus($product, $data['status']),
            ];
        }, 'Product status updated successfully.', 'Unable to update product status right now.');
    }

    public function productRequests(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'requests' => $this->productRequestService->requests($request->query()),
        ], 'Product requests retrieved successfully.', 'Unable to retrieve product requests right now.');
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
                'request' => $this->productRequestService->review($request->user(), $productRequest, $data, $data['gallery'] ?? null, $images),
            ];
        }, 'Product request reviewed successfully.', 'Unable to review product request right now.');
    }

    public function restockComparison(Request $request, int $productRequest): JsonResponse
    {
        return $this->respond(function () use ($request, $productRequest): array {
            $data = $this->validateApiRequest($request, [
                'days' => ['sometimes', 'integer', 'in:7,30,90'],
            ]);

            return [
                'comparison' => $this->restockReviewService->comparison($productRequest, (int) ($data['days'] ?? 30)),
            ];
        }, 'Restock comparison retrieved successfully.', 'Unable to retrieve restock comparison right now.');
    }

    public function allocateRestockLine(Request $request, int $productRequest): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $productRequest): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'source_store_id' => ['required', 'integer', 'exists:stores,id'],
                'quantity' => ['required', 'integer', 'min:1'],
                'idempotency_key' => ['required', 'string', 'max:120'],
            ]);
            $allocation = $this->restockReviewService->allocate($request->user(), $productRequest, $data);

            return response()->json([
                'message' => 'Restock allocation created successfully.',
                'data' => ['allocation' => $allocation],
            ], $allocation['replayed'] ? 200 : 201);
        }, 'Unable to allocate this restock line right now.', 'Unable to allocate this restock line right now.', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function updateRestockLine(Request $request, int $productRequest, string $action): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $productRequest, $action): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'idempotency_key' => ['required', 'string', 'max:120'],
                'reason' => ['sometimes', 'nullable', 'string', 'max:2000'],
            ]);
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
                $data['idempotency_key'],
                $data['reason'] ?? null,
            );

            return response()->json([
                'message' => 'Restock request line updated successfully.',
                'data' => ['line' => $line],
            ], $line['replayed'] ? 200 : 201);
        }, 'Unable to update this restock line right now.', 'Unable to update this restock line right now.', translateHttpExceptions: true, translateModelNotFound: true);
    }

    public function directAddProductRequest(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'store_id' => ['required', 'integer', 'exists:stores,id'],
                'product_id' => ['nullable', 'integer', 'exists:products,id'],
                'category_id' => ['nullable', 'integer', 'exists:categories,id', 'prohibits:product_id'],
                'quantity' => ['required', 'integer', 'min:1'],
                'name' => ['nullable', 'required_without:product_id', 'string', 'max:255'],
                // A new card's optional English name (ADR 0038); without it the queue translates.
                'name_en' => [...ProductNameTranslator::englishNameRules(), 'prohibits:product_id'],
                'details_en' => ['nullable', 'string', 'max:10000', 'prohibits:product_id'],
                'max_quantity_per_order' => [...BackofficeService::orderLimitRules(), 'prohibits:product_id'],
                'details' => ['nullable', 'required_without:product_id', 'string', 'max:10000'],
                'price' => ['nullable', 'required_without:product_id', 'numeric', 'min:0'],
                'qr_enabled' => ['nullable', 'boolean'],
            ] + ProductRequestService::directAddImageRules());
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

    public function reportOrderFulfillmentShortage(Request $request, int $allocation): JsonResponse
    {
        return $this->respond(function () use ($request, $allocation): array {
            $data = $this->validateApiRequest($request, [
                'note' => ['nullable', 'string', 'max:1000'],
            ]);

            return [
                'task' => $this->orderFulfillmentService->reportShortage($this->warehouseStore(), $allocation, $request->user(), $data['note'] ?? null),
            ];
        }, 'Warehouse fulfillment shortage reported successfully.', 'Unable to report warehouse fulfillment shortage right now.');
    }

    public function addOrderFulfillmentMessage(Request $request, int $allocation): JsonResponse
    {
        return $this->respond(function () use ($request, $allocation): array {
            $data = $this->validateApiRequest($request, [
                'body' => ['required', 'string', 'max:2000'],
            ]);

            return [
                'message_item' => $this->orderFulfillmentService->sourceMessage($this->warehouseStore(), $allocation, $request->user(), $data['body']),
            ];
        }, 'Warehouse fulfillment message sent successfully.', 'Unable to send warehouse fulfillment message right now.', 201);
    }

    public function showOrder(int $order): JsonResponse
    {
        return $this->respond(fn (): array => [
            'order' => $this->backofficeService->showOrder($order),
        ], 'Order retrieved successfully.', 'Unable to retrieve order right now.');
    }

    public function updateOrderStatus(Request $request, int $order): JsonResponse
    {
        return $this->respond(function () use ($request, $order): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'max:255'],
            ]);

            return [
                'order' => $this->backofficeService->updateOrderStatus($order, $data['status'], actor: $request->user()),
            ];
        }, 'Order status updated successfully.', 'Unable to update order status right now.');
    }

    public function messages(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'messages' => $this->backofficeService->messages($request->query()),
        ], 'Messages retrieved successfully.', 'Unable to retrieve messages right now.');
    }

    public function updateMessageStatus(Request $request, string $kind, int $message): JsonResponse
    {
        return $this->respond(function () use ($request, $kind, $message): array {
            $data = $this->validateApiRequest($request, [
                'status' => ['required', 'string', 'max:255'],
                'reply' => ['nullable', 'string'],
            ]);

            return [
                'message_item' => $this->backofficeService->updateMessageStatus($kind, $message, $data),
            ];
        }, 'Message updated successfully.', 'Unable to update message right now.');
    }

    public function notifications(Request $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'notifications' => $this->backofficeService->notifications(null, $request->user()),
        ], 'Notifications retrieved successfully.', 'Unable to retrieve notifications right now.');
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

            return [
                'profile' => $this->backofficeService->updateProfile($request->user(), $data),
            ];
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

    private function respond(callable $callback, string $message, string $errorMessage, int $status = 200): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($callback, $message, $status): JsonResponse {
            return response()->json([
                'message' => $message,
                'data' => $callback(),
            ], $status);
        }, $errorMessage, $errorMessage, translateHttpExceptions: true);
    }

    private function warehouseStore(): Store
    {
        return Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
    }
}
