<?php

namespace App\Models;

use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Store extends Model
{
    use HasFactory;

    protected $fillable = [
        'store_manager_id',
        'name',
        'kind',
        'system_key',
        'description',
        'email',
        'phone',
        'address',
        'status',
    ];

    /** The one rule for an active location: the presenter's aliases, trimming and null default. */
    public static function statusIsActive(?string $status): bool
    {
        return ApiPresenter::normalizeStoreStatus($status) === 'active';
    }

    public function isActive(): bool
    {
        return self::statusIsActive($this->status);
    }

    public function scopeActive(Builder $query): Builder
    {
        // Classify each stored spelling once with statusIsActive(), so SQL needs no alias list of its own.
        $statuses = $this->newQuery()->distinct()->whereNotNull('status')->pluck('status')
            ->filter(fn (string $status): bool => self::statusIsActive($status));

        return $query->where(fn (Builder $stores) => $stores
            ->whereNull('stores.status')
            ->orWhereIn('stores.status', $statuses));
    }

    public function manager(): BelongsTo
    {
        return $this->belongsTo(StoreManager::class, 'store_manager_id');
    }

    /**
     * The products this location holds: a balance row here, even at 0 (ADR 0043).
     */
    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class, 'store_stock_balances');
    }
}
