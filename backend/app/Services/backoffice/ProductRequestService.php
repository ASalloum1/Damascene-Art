<?php

namespace App\Services\backoffice;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ProductRequestService
{
    /** @return array<int, array{id:int,name:string,kind:string}> */
    public function directAddLocations(): array
    {
        return Store::query()
            ->where(function ($query): void {
                $query->where('kind', 'physical')->orWhere('system_key', 'central-warehouse');
            })
            ->where('status', 'active')
            ->orderBy('id')
            ->get(['id', 'name', 'kind'])
            ->map(fn (Store $store): array => [
                'id' => $store->id,
                'name' => $store->name,
                'kind' => $store->kind,
            ])
            ->all();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function submit(User $requester, Store $store, array $data, ?UploadedFile $image = null): array
    {
        $proposal = array_intersect_key($data, array_flip(['name', 'details', 'price']));

        if ($image) {
            $proposal['image'] = $image->store('product-requests', 'public');
        }

        $request = ProductRequest::query()->create([
            'type' => $data['type'],
            'status' => 'pending',
            'requester_id' => $requester->id,
            'requester_name' => $this->userName($requester),
            'store_id' => $store->id,
            'product_id' => $data['product_id'] ?? null,
            'quantity' => (int) ($data['quantity'] ?? 0),
            'proposal' => $proposal,
        ]);

        return $this->map($request->refresh());
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function requests(array $filters = [], ?Store $store = null): array
    {
        return ProductRequest::query()
            ->with(['store', 'product', 'resolvedProduct'])
            ->when($store, fn ($query) => $query->where('store_id', $store->id))
            ->when($filters['status'] ?? null, fn ($query, string $status) => $query->where('status', $status))
            ->when($filters['type'] ?? null, fn ($query, string $type) => $query->where('type', $type))
            ->latest('id')
            ->get()
            ->map(fn (ProductRequest $request): array => $this->map($request))
            ->values()
            ->all();
    }

    /**
     * A pending request is claimed before any related card or balance is read.
     * This makes a second reviewer return the committed decision without applying
     * the location quantity a second time.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function review(User $reviewer, int $requestId, array $data, ?UploadedFile $image = null): array
    {
        $decision = (string) $data['decision'];

        return DB::transaction(function () use ($reviewer, $requestId, $data, $image, $decision): array {
            $claimed = ProductRequest::query()
                ->whereKey($requestId)
                ->where('status', 'pending')
                ->update(['status' => 'processing']);

            if ($claimed === 0) {
                $existing = ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);

                return $this->map($existing);
            }

            $request = ProductRequest::query()->with(['store', 'product'])->findOrFail($requestId);

            if ($decision === 'reject') {
                $request->forceFill([
                    'status' => 'rejected',
                    'decision' => 'reject',
                    'reviewer_id' => $reviewer->id,
                    'reviewer_name' => $this->userName($reviewer),
                    'rejection_reason' => $data['rejection_reason'],
                ])->save();

                return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
            }

            if ($decision === 'link') {
                if ($request->type !== 'addition') {
                    throw ValidationException::withMessages(['decision' => 'Only an intake request can be linked to an existing product.']);
                }

                $product = Product::query()->findOrFail((int) $data['linked_product_id']);
                $before = $this->balanceQuantity($product->id, $request->store_id);
                $this->addBalance($product->id, $request->store_id, (int) $request->quantity);
                $after = $this->balanceQuantity($product->id, $request->store_id);

                $request->forceFill([
                    'status' => 'linked',
                    'decision' => 'link',
                    'reviewer_id' => $reviewer->id,
                    'reviewer_name' => $this->userName($reviewer),
                    'resolved_product_id' => $product->id,
                    'impact_before' => $this->impact($request->store, $before),
                    'impact_after' => $this->impact($request->store, $after),
                ])->save();

                return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
            }

            $proposal = $this->finalProposal($request->proposal ?? [], $data, $image);
            $product = $request->product;

            if ($request->type === 'modification') {
                if (! $product) {
                    throw new HttpException(404, 'The requested product no longer exists.');
                }

                $this->applyProposal($product, $proposal);
            } elseif (! $product) {
                $product = $this->createProduct($proposal);
            } elseif ($decision === 'edit') {
                $this->applyProposal($product, $proposal);
            }

            $before = $request->type === 'addition'
                ? $this->balanceQuantity($product->id, $request->store_id)
                : null;

            if ($request->type === 'addition') {
                $this->addBalance($product->id, $request->store_id, (int) $request->quantity);
            }

            $after = $request->type === 'addition'
                ? $this->balanceQuantity($product->id, $request->store_id)
                : null;

            $request->forceFill([
                'status' => 'approved',
                'decision' => $decision,
                'reviewer_id' => $reviewer->id,
                'reviewer_name' => $this->userName($reviewer),
                'resolved_product_id' => $product->id,
                'proposal' => $proposal,
                'impact_before' => $before === null ? null : $this->impact($request->store, $before),
                'impact_after' => $after === null ? null : $this->impact($request->store, $after),
            ])->save();

            return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
        });
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function directAdd(User $actor, Store $store, array $data, ?UploadedFile $image = null): array
    {
        if ($actor->type === 'online-manager') {
            $onlineStoreId = Store::query()->where('system_key', 'online-store')->value('id');

            abort_unless($onlineStoreId && (int) $onlineStoreId === $store->id, 403, 'Online managers can add stock only to the Online store.');
        } elseif ($actor->type === 'admin') {
            abort_unless($store->kind === 'physical' || $store->system_key === 'central-warehouse', 422, 'Choose a physical store or warehouse.');
        } else {
            abort(403);
        }

        return DB::transaction(function () use ($actor, $store, $data, $image): array {
            $proposal = isset($data['product_id']) ? [] : $this->finalProposal($data, [], $image);
            $product = isset($data['product_id'])
                ? Product::query()->findOrFail((int) $data['product_id'])
                : $this->createProduct($proposal);
            $before = $this->balanceQuantity($product->id, $store->id);
            $this->addBalance($product->id, $store->id, (int) $data['quantity']);
            $after = $this->balanceQuantity($product->id, $store->id);

            $request = ProductRequest::query()->create([
                'type' => 'addition',
                'status' => 'approved',
                'requester_id' => $actor->id,
                'requester_name' => $this->userName($actor),
                'reviewer_id' => $actor->id,
                'reviewer_name' => $this->userName($actor),
                'store_id' => $store->id,
                'product_id' => $product->id,
                'resolved_product_id' => $product->id,
                'quantity' => (int) $data['quantity'],
                'proposal' => $proposal,
                'decision' => 'direct_add',
                'impact_before' => $this->impact($store, $before),
                'impact_after' => $this->impact($store, $after),
            ]);

            return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
        });
    }

    /** @param array<string, mixed> $base @param array<string, mixed> $overrides @return array<string, mixed> */
    private function finalProposal(array $base, array $overrides, ?UploadedFile $image): array
    {
        $proposal = array_replace($base, array_intersect_key($overrides, array_flip(['name', 'details', 'price'])));

        if ($image) {
            $proposal['image'] = $image->store('product-requests', 'public');
        }

        return $proposal;
    }

    /** @param array<string, mixed> $proposal */
    private function createProduct(array $proposal): Product
    {
        $price = (float) ($proposal['price'] ?? 0);
        $image = $proposal['image'] ?? null;

        if ($image && ! Storage::disk('public')->exists($image)) {
            throw new HttpException(422, 'The submitted product image is no longer available.');
        }

        return Product::query()->create([
            'category_id' => null,
            'name' => (string) $proposal['name'],
            'details' => $proposal['details'] ?? null,
            'old_price' => $price,
            'new_price' => $price,
            'amount' => 0,
            'image' => $image ? $this->publicImageUrl((string) $image) : null,
            'status' => 'active',
            'average_rate' => 0,
        ]);
    }

    /** @param array<string, mixed> $proposal */
    private function applyProposal(Product $product, array $proposal): void
    {
        $changes = [];
        foreach (['name', 'details'] as $field) {
            if (array_key_exists($field, $proposal)) {
                $changes[$field] = $proposal[$field];
            }
        }
        if (array_key_exists('price', $proposal)) {
            $changes['new_price'] = (float) $proposal['price'];
        }
        if (array_key_exists('image', $proposal)) {
            $changes['image'] = $this->publicImageUrl((string) $proposal['image']);
        }

        if ($changes !== []) {
            $product->forceFill($changes)->save();
        }
    }

    private function balanceQuantity(int $productId, int $storeId): int
    {
        return (int) (DB::table('store_stock_balances')
            ->where('product_id', $productId)
            ->where('store_id', $storeId)
            ->value('quantity') ?? 0);
    }

    private function addBalance(int $productId, int $storeId, int $quantity): void
    {
        $now = now();
        DB::table('store_stock_balances')->insertOrIgnore([
            'product_id' => $productId,
            'store_id' => $storeId,
            'quantity' => 0,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        DB::table('store_stock_balances')
            ->where('product_id', $productId)
            ->where('store_id', $storeId)
            ->increment('quantity', $quantity, ['updated_at' => $now]);
    }

    /** @return array{store_id:int,store_name:string,quantity:int} */
    private function impact(Store $store, int $quantity): array
    {
        return [
            'store_id' => $store->id,
            'store_name' => $store->name,
            'quantity' => $quantity,
        ];
    }

    private function userName(User $user): string
    {
        return trim($user->first_name.' '.$user->last_name);
    }

    private function publicImageUrl(string $path): string
    {
        return str_starts_with($path, '/storage/') ? $path : '/storage/'.ltrim($path, '/');
    }

    /** @return array<string, mixed> */
    private function map(ProductRequest $request): array
    {
        $request->loadMissing(['store', 'product', 'resolvedProduct']);
        $proposal = $request->proposal ?? [];
        if (! empty($proposal['image'])) {
            $proposal['image'] = $this->publicImageUrl((string) $proposal['image']);
        }

        return [
            'id' => $request->id,
            'number' => $request->request_number,
            'type' => $request->type,
            'status' => $request->status,
            'requester' => [
                'id' => $request->requester_id,
                'name' => $request->requester_name,
            ],
            'store' => [
                'id' => $request->store->id,
                'name' => $request->store->name,
                'kind' => $request->store->kind,
            ],
            'product' => $request->product ? [
                'id' => $request->product->id,
                'name' => $request->product->name,
                'image' => $request->product->image,
                'details' => $request->product->details,
                'price' => (float) ($request->product->new_price ?? $request->product->old_price ?? 0),
            ] : null,
            'resolved_product' => $request->resolvedProduct ? [
                'id' => $request->resolvedProduct->id,
                'name' => $request->resolvedProduct->name,
                'image' => $request->resolvedProduct->image,
                'details' => $request->resolvedProduct->details,
                'price' => (float) ($request->resolvedProduct->new_price ?? $request->resolvedProduct->old_price ?? 0),
            ] : null,
            'quantity' => (int) $request->quantity,
            'proposal' => $proposal,
            'decision' => $request->decision,
            'reviewer' => $request->reviewer_id ? [
                'id' => $request->reviewer_id,
                'name' => $request->reviewer_name,
            ] : null,
            'rejection_reason' => $request->rejection_reason,
            'impact' => $request->impact_before !== null || $request->impact_after !== null ? [
                'before' => $request->impact_before,
                'after' => $request->impact_after,
            ] : null,
            'created_at' => $request->created_at,
            'updated_at' => $request->updated_at,
        ];
    }
}
