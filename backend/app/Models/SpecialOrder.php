<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A custom order («طلب مخصص») or a wholesale request («طلب جملة»): spec #245. A restoration
 * request («طلب ترميم», #415) is a custom order with a mark and private pictures of its own
 * (ADR 0061): whoever names a request asks kind(), not the `type` column. All share one id
 * space. `pudget` is the customer's approximate budget (the column name predates the spec).
 * Rows sent before #258 have no lines and keep their single category/variants/description fields.
 */
class SpecialOrder extends Model
{
    use HasFactory;

    public const TYPE_CUSTOM = 'custom';

    public const TYPE_WHOLESALE = 'wholesale';

    /** What kind() says of a marked custom order; never in the `type` column. */
    public const KIND_RESTORATION = 'restoration';

    /** A wholesale request asks for at least this many of each product (owner, 11 Dec 2026). */
    public const WHOLESALE_MIN_PER_PRODUCT = 2;

    /** The organization types and extras of a wholesale request (frontend/shared/specialRequests/wholesaleFields.js). */
    public const ORGANIZATION_TYPES = ['hotel', 'restaurant', 'company', 'retailer', 'public', 'other'];

    /** «ملاحظات على الطلب»: `other` («أخرى») comes with the customer's note in `notes` (owner, 58). */
    public const CUSTOMIZATIONS = ['logo', 'gift_wrap', 'card', 'other'];

    public const BUDGET_BASES = ['total', 'unit'];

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
        'organization_name',
        'organization_type',
        'contact_phone',
        'delivery_city',
        'delivery_date',
        'budget_basis',
        'customizations',
        'notes',
        'collected_amount',
        'collected_at',
        'collected_by',
        'quoted_price',
        'quoted_at',
        'quoted_by',
        'is_restoration',
        'restoration_id',
        'request_key',
        'pictures_folder',
        'pictures',
    ];

    protected $attributes = [
        'type' => self::TYPE_CUSTOM,
        'is_restoration' => false,
    ];

    protected $casts = [
        'is_read' => 'boolean',
        'decided_at' => 'datetime',
        'cancelled_at' => 'datetime',
        'delivery_date' => 'date:Y-m-d',
        'customizations' => 'array',
        'shipped_at' => 'datetime',
        'collected_at' => 'datetime',
        'quoted_at' => 'datetime',
        'is_restoration' => 'boolean',
        'pictures' => 'array',
    ];

    /** What everybody calls the request; no type is a custom order. */
    public function kind(): string
    {
        return $this->isRestoration() ? self::KIND_RESTORATION : ($this->isWholesale() ? self::TYPE_WHOLESALE : self::TYPE_CUSTOM);
    }

    /** «طلب ترميم», «طلب جملة» or «طلب مخصص». */
    public function label(): string
    {
        return [
            self::KIND_RESTORATION => 'طلب ترميم',
            self::TYPE_WHOLESALE => 'طلب جملة',
            self::TYPE_CUSTOM => 'طلب مخصص',
        ][$this->kind()];
    }

    public function isWholesale(): bool
    {
        return $this->type === self::TYPE_WHOLESALE;
    }

    /** The customer wants a broken box restored, and sent its pictures instead of products (#415). */
    public function isRestoration(): bool
    {
        return $this->is_restoration;
    }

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

    /** The admin who last sent the customer a price («أرسل السعر للعميل», #245 round 4). */
    public function quotedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'quoted_by');
    }
}
