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

    public function scopeActive(Builder $query): Builder
    {
        // Classify each spelling once with the presenter's Unicode trimming and alias rules.
        $statuses = $this->newQuery()->distinct()->whereNotNull('status')->pluck('status')
            ->filter(fn (string $status): bool => ApiPresenter::normalizeStoreStatus($status) === 'active');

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
