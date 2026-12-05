<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class RestockRequest extends Model
{
    protected $fillable = [
        'requester_id',
        'requester_name',
        'store_id',
    ];

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requester_id');
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function lines(): HasMany
    {
        return $this->hasMany(ProductRequest::class)->orderBy('id');
    }

    public function getRequestNumberAttribute(): string
    {
        return 'RR-'.str_pad((string) $this->id, 6, '0', STR_PAD_LEFT);
    }
}
