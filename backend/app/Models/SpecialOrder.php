<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A custom order («طلب مخصص») or a wholesale request («طلب جملة»): spec #245.
 * Both types share one id space. `pudget` is the customer's approximate budget
 * (the column name predates the spec). Rows sent before #258 have no lines and
 * keep their single category/variants/description fields.
 */
class SpecialOrder extends Model
{
    use HasFactory;

    public const TYPE_CUSTOM = 'custom';

    public const TYPE_WHOLESALE = 'wholesale';

    protected $fillable = [
        'customer_id',
        'type',
        'store_id',
        'category',
        'variants',
        'pudget',
        'description',
        'photo',
        'status',
        'is_read',
        'reply',
        'agreed_price',
        'decided_at',
        'decided_by',
        'decision_reason',
        'cancelled_at',
        'cancelled_by',
        'cancellation_reason',
        'collected_amount',
        'collected_at',
        'collected_by',
    ];

    protected $attributes = [
        'type' => self::TYPE_CUSTOM,
    ];

    protected $casts = [
        'is_read' => 'boolean',
        'decided_at' => 'datetime',
        'cancelled_at' => 'datetime',
        'collected_at' => 'datetime',
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function lines(): HasMany
    {
        return $this->hasMany(SpecialOrderLine::class)->orderBy('position');
    }

    public function decidedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'decided_by');
    }

    public function cancelledBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cancelled_by');
    }

    /** The admin who recorded the collected amount at «تم التسليم» (#263). */
    public function collectedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'collected_by');
    }
}
