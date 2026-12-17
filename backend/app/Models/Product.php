<?php

namespace App\Models;

use App\Jobs\TranslateProductName;
use App\Services\shared\ProductNameTranslator;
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

    protected $appends = ['images', 'english_name'];

    // Customers get `english_name`, the name to show in English; the staff field and the
    // stored translation stay inside (ADR 0038).
    protected $hidden = ['pending_initial_gallery_request_id', 'name_en', 'name_en_auto', 'name_en_auto_source', 'name_en_auto_failed_source'];

    protected $fillable = [
        'category_id',
        'name',
        'name_en',
        'details',
        'old_price',
        'new_price',
        'amount',
        'image',
        'qr_enabled',
        'status',
        'pending_initial_gallery_request_id',
        'online_hidden',
        'average_rate',
    ];

    protected function casts(): array
    {
        return [
            'qr_enabled' => 'boolean',
            'online_hidden' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        // A translation of the Arabic name belongs to that name only.
        static::saving(function (Product $product): void {
            if ($product->isDirty('name') && $product->name_en_auto_source !== $product->name) {
                $product->name_en_auto = null;
                $product->name_en_auto_source = null;
            }
            if ($product->isDirty('name') && $product->name_en_auto_failed_source !== $product->name) {
                $product->name_en_auto_failed_source = null;
            }
        });

        // Saving never waits for the model: the queue translates (ADR 0038, #227).
        static::saved(function (Product $product): void {
            if (($product->wasRecentlyCreated || $product->wasChanged(['name', 'name_en'])) && $product->needsTranslation()) {
                TranslateProductName::dispatch($product->id)->afterCommit();
            }
        });
    }

    /** The name shown in the English interface: the staff's, else the translation of the current Arabic name. */
    public function getEnglishNameAttribute(): ?string
    {
        if (filled($this->name_en)) {
            return $this->name_en;
        }

        return filled($this->name_en_auto) && $this->name_en_auto_source === $this->name ? $this->name_en_auto : null;
    }

    /**
     * An Arabic name with no English name of its own, no translation of it yet, and no answer
     * for it that was not a name.
     */
    public function needsTranslation(): bool
    {
        return blank($this->name_en)
            && ProductNameTranslator::isArabic((string) $this->name)
            && ! ($this->name_en_auto_source === $this->name && filled($this->name_en_auto))
            && $this->name_en_auto_failed_source !== $this->name
            && ProductNameTranslator::enabled();
    }

    public static function qrCodeForId(int $id): string
    {
        return 'QR-DA-'.str_pad((string) $id, 3, '0', STR_PAD_LEFT);
    }

    public static function idFromQrCode(string $code): ?int
    {
        if (! preg_match('/^QR-DA-(\d{3,})$/i', trim($code), $matches)) {
            return null;
        }

        $id = filter_var(ltrim($matches[1], '0') ?: '0', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

        return $id === false ? null : $id;
    }

    public function getQrCodeAttribute(): ?string
    {
        return $this->qr_enabled ? static::qrCodeForId((int) $this->getKey()) : null;
    }

    public function scopeCustomerVisible(Builder $query): Builder
    {
        return $query
            ->where('online_hidden', false)
            ->where(function (Builder $products): void {
                $products->whereNull('category_id')
                    ->orWhereHas('category', fn (Builder $category) => $category->where('is_active', true));
            })
            ->whereNull('pending_initial_gallery_request_id')
            ->where(function (Builder $statusQuery): void {
                $statusQuery
                    ->whereNull('status')
                    ->orWhereRaw('LOWER(TRIM(status)) NOT IN (?, ?)', ['hidden', 'مخفي']);
            });
    }

    public function isCustomerVisible(): bool
    {
        return ! $this->isHiddenOnline()
            && $this->pending_initial_gallery_request_id === null
            && ApiPresenter::normalizeProductStatus($this->status) !== 'hidden';
    }

    // Existing cart lines stay removable, but have no online stock while hidden.
    public function isHiddenOnline(): bool
    {
        return $this->online_hidden || ($this->category_id !== null && ! $this->category?->is_active);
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
