<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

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

    public function category(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function rateFeedbackProducts(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(RateFeedbackProduct::class);
    }

    public function productCarts(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(ProductCart::class);
    }

    public function wishLists(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(WishList::class, 'products_id');
    }
}
