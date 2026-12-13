<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Coupon extends Model
{
    use HasFactory;

    public const CODE_RULE = 'regex:/\A[A-Z0-9_-]{3,20}\z/i';

    protected $fillable = [
        'admin_id',
        'created_by_user_id',
        'name',
        'code',
        'type',
        'value',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'pos_starts_at' => 'datetime',
            'pos_ends_at' => 'datetime',
            'pos_usage_count' => 'integer',
            'pos_usage_limit' => 'integer',
        ];
    }

    public function admin(): BelongsTo
    {
        return $this->belongsTo(Admin::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }
}
