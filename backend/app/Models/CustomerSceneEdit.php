<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A picture that an image model made for a customer (POST /api/customers/scene/customer-edit).
 */
class CustomerSceneEdit extends Model
{
    /** Their own photo, changed or with a product in it. */
    public const SCENE = 'scene';

    /** A product of the shop as they wish it: with a name on it, or changed in another way. */
    public const WISH = 'wish';

    public const PURPOSES = [self::SCENE, self::WISH];

    protected $fillable = [
        'customer_id',
        'purpose',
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
