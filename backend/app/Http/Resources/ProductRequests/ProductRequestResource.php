<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use App\Http\Resources\Categories\CategoryRefResource;
use App\Http\Resources\Stores\StoreRefResource;
use App\Models\Category;
use App\Models\ProductRequest;
use Illuminate\Http\Request;

/** @mixin ProductRequest */
class ProductRequestResource extends ApiResource
{
    /** @param array<string, mixed> $proposal what the store proposes, with addresses for its pictures instead of their paths */
    public function __construct(
        ProductRequest $productRequest,
        private readonly array $proposal,
        private readonly ?Category $productCategory,
        private readonly ?Category $proposedCategory,
        private readonly ?int $previewQuantity,
        private readonly bool $scenePublicationPending = false,
    ) {
        parent::__construct($productRequest);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->request_number,
            'type' => $this->type,
            'status' => $this->status,
            'requester' => [
                'id' => $this->requester_id,
                'name' => $this->requester_name,
            ],
            'store' => StoreRefResource::make($this->store)->resolve(),
            'product' => $this->product ? [
                'id' => $this->product->id,
                'name' => $this->product->name,
                'image' => $this->product->image,
                'details' => $this->product->details,
                'price' => (float) ($this->product->new_price ?? $this->product->old_price ?? 0),
                'category' => $this->productCategory ? CategoryRefResource::make($this->productCategory)->resolve() : null,
            ] : null,
            'resolved_product' => $this->resolvedProduct ? [
                'id' => $this->resolvedProduct->id,
                'name' => $this->resolvedProduct->name,
                'image' => $this->resolvedProduct->image,
                'details' => $this->resolvedProduct->details,
                'price' => (float) ($this->resolvedProduct->new_price ?? $this->resolvedProduct->old_price ?? 0),
            ] : null,
            'quantity' => $this->quantity === null ? null : (int) $this->quantity,
            /**
             * Only the fields that the store wants to change.
             *
             * @var array{
             *     name?: string, name_en?: string, details?: string|null, price?: float|null, image?: string|null, category_id?: int|null,
             *     store_id?: int, quantity?: int, qr_enabled?: bool|null, max_quantity_per_order?: int|null,
             *     gallery?: array{
             *         revision: int, base_fingerprint: string, changed?: bool,
             *         entries: list<array{
             *             product_image_id?: int, draft_image_id?: string, image_url: string|null, sort_order: int, is_primary: bool,
             *             removed: bool, source: string, status: string|null, uploaded_by_user_id: int|null,
             *         }>,
             *     },
             *     gallery_publication?: array{status: string, approved_by_user_id: int|null},
             *     marketing_scene?: array{theme_id: string|null, status: string, image_url: string|null, preview_url: string|null},
             *     scene_draft_id?: string, scene_index?: int,
             * }
             */
            'proposal' => $this->typedProposal(),
            // The suggested (or, once approved, final) category; null is «غير مصنف» or one deleted since.
            'proposed_category' => $this->proposedCategory ? CategoryRefResource::make($this->proposedCategory)->resolve() : null,
            'decision' => $this->decision,
            'reviewer' => $this->reviewer_id ? [
                'id' => $this->reviewer_id,
                'name' => $this->reviewer_name,
            ] : null,
            'rejection_reason' => $this->rejection_reason,
            'preview_quantity' => $this->previewQuantity,
            /** @var array{before: array{store_id: int, store_name: string, quantity: int}|null, after: array{store_id: int, store_name: string, quantity: int}|null}|null */
            'impact' => $this->impact_before !== null || $this->impact_after !== null ? [
                'before' => $this->impact_before,
                'after' => $this->impact_after,
            ] : null,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            ...($this->scenePublicationPending ? ['scene_publication_pending' => true] : []),
        ];
    }

    /** A form with pictures sends its values as texts, and the request keeps them so. */
    private function typedProposal(): object
    {
        $proposal = $this->proposal;
        $types = [
            'price' => 'floatval', 'qr_enabled' => 'boolval',
            ...array_fill_keys(['category_id', 'store_id', 'quantity', 'max_quantity_per_order', 'scene_index'], 'intval'),
        ];
        foreach (array_intersect_key($types, array_filter($proposal, fn (mixed $value): bool => $value !== null)) as $field => $typed) {
            $proposal[$field] = $typed($proposal[$field]);
        }

        return (object) $proposal; // an empty list would be `[]`
    }
}
