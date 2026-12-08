<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductRequest extends Model
{
    protected $fillable = [
        'type',
        'restock_request_id',
        'status',
        'requester_id',
        'requester_name',
        'reviewer_id',
        'reviewer_name',
        'reviewed_at',
        'store_id',
        'product_id',
        'resolved_product_id',
        'quantity',
        'proposal',
        'decision',
        'rejection_reason',
        'restock_close_reason',
        'restock_closed_quantity',
        'impact_before',
        'impact_after',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'restock_closed_quantity' => 'integer',
            'reviewed_at' => 'datetime',
            'proposal' => 'array',
            'impact_before' => 'array',
            'impact_after' => 'array',
        ];
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requester_id');
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewer_id');
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function resolvedProduct(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'resolved_product_id');
    }

    public function restockRequest(): BelongsTo
    {
        return $this->belongsTo(RestockRequest::class);
    }

    public function restockAllocations(): HasMany
    {
        return $this->hasMany(RestockRequestAllocation::class)->orderBy('id');
    }

    public function restockEvents(): HasMany
    {
        return $this->hasMany(RestockRequestEvent::class)->orderBy('id');
    }

    public function getRequestNumberAttribute(): string
    {
        return 'PR-'.str_pad((string) $this->id, 6, '0', STR_PAD_LEFT);
    }
}
