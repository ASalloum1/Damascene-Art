<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Controller;
use App\Http\Requests\admins\CategoryRequest;
use App\Http\Requests\admins\DeleteCategoryRequest;
use App\Http\Requests\admins\ReorderCategoriesRequest;
use App\Http\Resources\Categories\StaffCategoryResource;
use App\Http\Resources\Products\ProductPreviewResource;
use App\Models\Category;
use App\Models\Product;
use App\Services\backoffice\CategoryCreator;
use App\Services\customers\CategoryService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * Keeps categories catalog-wide with optional English name and manual position order.
 */
class CategoryController extends Controller
{
    public function __construct(
        private readonly CategoryCreator $categoryCreator,
        private readonly CategoryService $categoryService,
    ) {}

    public function index(): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Categories retrieved successfully.',
            'data' => $this->listPayload(),
        ]), 'Unable to retrieve categories right now.', 'CategoryController.index');
    }

    public function store(CategoryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $category = $this->categoryCreator->create($request->validated());

            $category->loadCount('products');

            return response()->json([
                'message' => 'Category created successfully.',
                'data' => [
                    'category' => StaffCategoryResource::make($category)->resolve(),
                ],
            ], 201);
        }, 'Unable to create category right now.', 'CategoryController.store');
    }

    public function update(CategoryRequest $request, Category $category): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $category): JsonResponse {
            $category->fill($request->validated())->save();

            $category->loadCount('products')->load($this->previewProducts())
                ->setAttribute('shop_products_count', $this->categoryService->shopCounts()[$category->id] ?? 0);

            return response()->json([
                'message' => 'Category updated successfully.',
                'data' => [
                    'category' => StaffCategoryResource::make($category)->resolve(),
                ],
            ]);
        }, 'Unable to update category right now.', 'CategoryController.update', context: ['category_id' => $category->id]);
    }

    public function reorder(ReorderCategoriesRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $orderedIds = array_map('intval', $request->validated('category_ids'));

            DB::transaction(function () use ($orderedIds): void {
                $existingIds = Category::query()
                    ->pluck('id')
                    ->map(fn ($id): int => (int) $id)
                    ->all();

                // The whole order is saved at once: a list from a stale page (a category added,
                // deleted or listed twice) changes nothing.
                if (count($orderedIds) !== count($existingIds) || array_diff($existingIds, $orderedIds) !== []) {
                    $validator = Validator::make([], []);
                    $validator->errors()->add('category_ids', 'The order must list every category exactly once. Reload the categories and try again.');

                    throw CategoryCreator::invalid($validator, ['category_ids' => CategoryCreator::ORDER_STALE]);
                }

                $this->savePositions($orderedIds);
            });

            return response()->json([
                'message' => 'Category order updated successfully.',
                'data' => $this->listPayload(),
            ]);
        }, 'Unable to update category order right now.', 'CategoryController.reorder');
    }

    public function destroy(DeleteCategoryRequest $request, Category $category): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $category): JsonResponse {
            $data = $request->validated();

            $targetCategoryId = isset($data['target_category_id']) ? (int) $data['target_category_id'] : null;

            if ($targetCategoryId !== null && $targetCategoryId === (int) $category->id) {
                throw ValidationException::withMessages([
                    'target_category_id' => 'Cannot move products into the category being deleted.',
                ]);
            }

            [$movedCount, $stayHidden] = DB::transaction(function () use ($category, $targetCategoryId): array {
                // «غير مصنف» hides nothing, so what a hidden category hid is hidden product by product: deleting the
                // category must not put it back in the shop (owner, 2026-12-27).
                $stayHidden = $targetCategoryId === null && ! Category::query()->whereKey($category->id)->lockForUpdate()->value('is_active');
                $moved = Product::query()
                    ->where('category_id', $category->id)
                    ->update(['category_id' => $targetCategoryId, ...($stayHidden ? ['online_hidden' => true] : [])]);

                // The product search hears of the moved products from this.
                $category->delete();

                $this->savePositions(Category::query()->orderBy('position')->orderBy('id')->pluck('id')->all());

                return [$moved, $stayHidden];
            });

            return response()->json([
                'message' => 'Category deleted successfully.',
                'data' => [
                    'deleted_id' => $category->id,
                    'moved_products_count' => $movedCount,
                    'target_category_id' => $targetCategoryId,
                    'products_stay_hidden' => $stayHidden,
                ],
            ]);
        }, 'Unable to delete category right now.', 'CategoryController.destroy', context: ['category_id' => $category->id]);
    }

    /**
     * @return array<string, mixed>
     */
    private function listPayload(): array
    {
        $categories = Category::query()
            ->withCount('products')
            ->with($this->previewProducts())
            ->orderBy('position')
            ->orderBy('id')
            ->get();
        $shopCounts = $this->categoryService->shopCounts();
        $categories->each(fn (Category $category) => $category->setAttribute('shop_products_count', $shopCounts[$category->id] ?? 0));

        $uncategorizedCount = Product::query()->whereNull('category_id')->count();
        $uncategorizedPreview = Product::query()
            ->whereNull('category_id')
            ->select('id', 'name', 'name_en', 'new_price', 'status', 'image')
            ->orderBy('id')
            ->limit(4)
            ->get()
            ->map(fn (Product $product): array => ProductPreviewResource::make($product)->resolve())
            ->values()
            ->all();

        return [
            'categories' => $categories->map(fn (Category $category): array => StaffCategoryResource::make($category)->resolve())->values()->all(),
            'uncategorized_count' => $uncategorizedCount,
            'uncategorized_shop_count' => (int) ($shopCounts[0] ?? 0),
            'uncategorized_preview_products' => $uncategorizedPreview,
            'total_products_count' => Product::query()->count(),
        ];
    }

    /**
     * Positions 1, 2, 3… in the order given.
     *
     * @param  array<int, int>  $orderedIds
     */
    private function savePositions(array $orderedIds): void
    {
        foreach (array_values($orderedIds) as $index => $categoryId) {
            Category::query()->whereKey($categoryId)->update(['position' => $index + 1]);
        }
    }

    /**
     * The eager load behind a category's preview products.
     *
     * @return array<string, Closure>
     */
    private function previewProducts(): array
    {
        return ['products' => fn ($query) => $query
            ->select('id', 'category_id', 'name', 'name_en', 'new_price', 'status', 'image')
            ->orderBy('id')];
    }
}
