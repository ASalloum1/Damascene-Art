<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An image a customer generated in the scene editor (POST /api/scene/customer-edit).
 */
class CustomerSceneEdit extends Model
{
    protected $fillable = [
        'customer_id',
        'image_path',
        'prompt',
        'source_type',
        'source_product_id',
        'model',
        'input_tokens',
        'output_tokens',
        'used_in_order',
        'used_in_order_at',
    ];

    protected $casts = [
        'used_in_order' => 'boolean',
        'used_in_order_at' => 'datetime',
        'input_tokens' => 'integer',
        'output_tokens' => 'integer',
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function sourceProduct(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'source_product_id');
    }
}
