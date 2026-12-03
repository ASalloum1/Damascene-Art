<?php

namespace App\Models;

use App\Support\ApiPresenter;
use App\Support\ProductImagePath;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Product extends Model
{
    use HasFactory;

    protected $appends = ['images'];

    protected $hidden = ['pending_initial_gallery_request_id'];

    protected $fillable = [
        'category_id',
        'name',
        'details',
        'old_price',
        'new_price',
        'amount',
        'image',
        'status',
        'pending_initial_gallery_request_id',
        'average_rate',
    ];

    public function scopeCustomerVisible(Builder $query): Builder
    {
        return $query
            ->whereNull('pending_initial_gallery_request_id')
            ->where(function (Builder $statusQuery): void {
                $statusQuery
                    ->whereNull('status')
                    ->orWhereRaw('LOWER(TRIM(status)) NOT IN (?, ?)', ['hidden', 'مخفي']);
            });
    }

    public function isCustomerVisible(): bool
    {
        return $this->pending_initial_gallery_request_id === null
            && ApiPresenter::normalizeProductStatus($this->status) !== 'hidden';
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function rateFeedbackProducts(): HasMany
    {
        return $this->hasMany(RateFeedbackProduct::class);
    }

    public function productImages(): HasMany
    {
        return $this->hasMany(ProductImage::class)->orderBy('sort_order')->orderBy('id');
    }

    /** @return array<int, string> */
    public function getImagesAttribute(): array
    {
        $gallery = $this->relationLoaded('productImages')
            ? $this->getRelation('productImages')
            : $this->productImages()->get();

        return $gallery
            ->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])
            ->map(fn (ProductImage $image): string => ProductImagePath::url($image->image_path))
            ->values()
            ->all();
    }

    public function productCarts(): HasMany
    {
        return $this->hasMany(ProductCart::class);
    }

    public function wishLists(): HasMany
    {
        return $this->hasMany(WishList::class, 'products_id');
    }

    public function stockBalances(): HasMany
    {
        return $this->hasMany(StoreStockBalance::class);
    }

    public function onlineSourcePreferences(): HasMany
    {
        return $this->hasMany(OnlineProductSourcePreference::class);
    }

    public function onlineWarehouseAllowance(): HasOne
    {
        return $this->hasOne(OnlineWarehouseAllowance::class);
    }
}
