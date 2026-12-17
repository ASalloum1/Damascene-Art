<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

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

    public function manager(): BelongsTo
    {
        return $this->belongsTo(StoreManager::class, 'store_manager_id');
    }

    public function categories(): HasMany
    {
        return $this->hasMany(Category::class);
    }

    /**
     * The products this location holds: a balance row here, even at 0 (ADR 0043).
     */
    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class, 'store_stock_balances');
    }
}
