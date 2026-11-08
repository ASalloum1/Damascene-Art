<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Product extends Model
{
    use HasFactory;

    protected $fillable = [
        'category_id',
        'name',
        'old_price',
        'new_price',
        'amount',
        'image',
        'status',
        'average_rate',
    ];

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function rateFeedbackProducts(): HasMany
    {
        return $this->hasMany(RateFeedbackProduct::class);
    }

    public function productCarts(): HasMany
    {
        return $this->hasMany(ProductCart::class);
    }

    public function wishLists(): HasMany
    {
        return $this->hasMany(WishList::class, 'products_id');
    }
}
