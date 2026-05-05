<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class SpecialOrder extends Model
{
    use HasFactory;

    protected $fillable = [
        'customer_id',
        'store_id',
        'category',
        'variants',
        'pudget',
        'description',
        'photo',
        'status',
        'is_read',
        'reply',
    ];

    protected $casts = [
        'is_read' => 'boolean',
    ];

    public function customer(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function store(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Store::class);
    }
}
