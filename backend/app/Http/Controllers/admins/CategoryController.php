<?php

namespace App\Http\Controllers\admins;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use App\Services\backoffice\CategoryCreator;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * Keeps categories catalog-wide with optional English name and manual position order.
 */
class CategoryController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly CategoryCreator $categoryCreator,
    ) {}

    public function index(): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Categories retrieved successfully.',
            'data' => $this->listPayload(),
        ]), 'Unable to retrieve categories right now.', 'CategoryController.index');
    }

    public function store(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = CategoryCreator::validate($request->all(), [
                'name' => CategoryCreator::nameRules(),
                'name_en' => CategoryCreator::englishNameRules(),
                'is_active' => ['sometimes', 'boolean'],
            ]);

            $category = $this->categoryCreator->create($data);

            $category->loadCount('products');

            return response()->json([
                'message' => 'Category created successfully.',
                'data' => [
                    'category' => $this->presentCategory($category),
                ],
            ], 201);
        }, 'Unable to create category right now.', 'CategoryController.store');
    }

    public function update(Request $request, Category $category): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $category): JsonResponse {
            $data = CategoryCreator::validate($request->all(), [
                'name' => CategoryCreator::nameRules($category),
                'name_en' => CategoryCreator::englishNameRules($category),
                'is_active' => ['sometimes', 'boolean'],
            ]);

            $category->fill($data)->save();

            $category->loadCount('products')->load($this->previewProducts());

            return response()->json([
                'message' => 'Category updated successfully.',
                'data' => [
                    'category' => $this->presentCategory($category),
                ],
            ]);
        }, 'Unable to update category right now.', 'CategoryController.update', context: ['category_id' => $category->id]);
    }

    public function reorder(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'category_ids' => ['required', 'array', 'min:1'],
                'category_ids.*' => ['required', 'integer'],
            ]);

            $orderedIds = array_map('intval', $data['category_ids']);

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

    public function destroy(Request $request, Category $category): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $category): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'target_category_id' => ['nullable', 'integer', 'exists:categories,id'],
            ]);

            $targetCategoryId = isset($data['target_category_id']) ? (int) $data['target_category_id'] : null;

            if ($targetCategoryId !== null && $targetCategoryId === (int) $category->id) {
                throw ValidationException::withMessages([
                    'target_category_id' => 'Cannot move products into the category being deleted.',
                ]);
            }

            $movedCount = DB::transaction(function () use ($category, $targetCategoryId): int {
                $moved = Product::query()
                    ->where('category_id', $category->id)
                    ->update(['category_id' => $targetCategoryId]);

                $category->delete();

                $this->savePositions(Category::query()->orderBy('position')->orderBy('id')->pluck('id')->all());

                return $moved;
            });

            return response()->json([
                'message' => 'Category deleted successfully.',
                'data' => [
                    'deleted_id' => $category->id,
                    'moved_products_count' => $movedCount,
                    'target_category_id' => $targetCategoryId,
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

        $uncategorizedCount = Product::query()->whereNull('category_id')->count();
        $uncategorizedPreview = Product::query()
            ->whereNull('category_id')
            ->select('id', 'name', 'name_en', 'new_price', 'status')
            ->orderBy('id')
            ->limit(4)
            ->get()
            ->map(fn (Product $product): array => $this->presentPreviewProduct($product))
            ->values()
            ->all();

        return [
            'categories' => $categories->map(fn (Category $category): array => $this->presentCategory($category))->values()->all(),
            'uncategorized_count' => $uncategorizedCount,
            'uncategorized_preview_products' => $uncategorizedPreview,
            'total_products_count' => Product::query()->count(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentCategory(Category $category): array
    {
        $products = $category->relationLoaded('products') ? $category->products : collect();

        return [
            'id' => $category->id,
            'name' => $category->name,
            'name_en' => $category->name_en,
            'is_active' => $category->is_active,
            'position' => (int) $category->position,
            'products_count' => (int) ($category->products_count ?? $products->count()),
            'preview_products' => $products->take(4)->map(fn (Product $product): array => $this->presentPreviewProduct($product))->values()->all(),
            'created_at' => $category->created_at?->toISOString(),
            'updated_at' => $category->updated_at?->toISOString(),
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
     * The eager load behind a category card's preview products.
     *
     * @return array<string, Closure>
     */
    private function previewProducts(): array
    {
        return ['products' => fn ($query) => $query
            ->select('id', 'category_id', 'name', 'name_en', 'new_price', 'status')
            ->orderBy('id')];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentPreviewProduct(Product $product): array
    {
        return [
            'id' => $product->id,
            'name' => $product->name,
            'name_en' => $product->name_en,
            'price' => (float) ($product->new_price ?? 0),
            'status' => $product->status,
        ];
    }
}
