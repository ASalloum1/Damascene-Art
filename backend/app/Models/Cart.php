<?php

namespace App\Models;

use App\Support\ApiPresenter;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Facades\DB;

class Cart extends Model
{
    use HasFactory;

    /** Online orders that count as sales: neither cancelled nor refused. */
    public function scopeOnlineSales(Builder $query): Builder
    {
        // Match ApiPresenter's case and separator normalization before loading any order lines.
        $excluded = array_map(fn ($status) => str_replace(['-', ' '], '_', $status),
            ApiPresenter::orderStatusAliases(['cart', 'cancelled', 'refused']));

        return $query->whereNotIn(DB::raw("REPLACE(REPLACE(LOWER(TRIM(COALESCE(status, ''))), '-', '_'), ' ', '_')"), $excluded);
    }

    public function scopeOnlineSalesBetween(Builder $query, DateTimeInterface $start, DateTimeInterface $endExclusive): Builder
    {
        return $query->onlineSales()->whereRaw('COALESCE(placed_at, created_at) >= ?', [$start])
            ->whereRaw('COALESCE(placed_at, created_at) < ?', [$endExclusive]);
    }

    protected $fillable = [
        'customer_id',
        'status',
        'order_number',
        'language',
        'payment_method',
        'placed_at',
        'feedback',
        'rate',
        'note',
        'secondary_phone',
        'coupon_name',
        'total_price_after_coupon',
        'total_price_before_coupon',
        'last_items_changed_at',
        'pricing_revision',
        'shipped_by_user_id',
        'cancelled_by_user_id',
        'shipped_at',
        'cancelled_at',
        'processing_at',
        'completed_at',
        'returned_at',
        'refused_at',
        'delivered_by_user_id',
    ];

    /** The column that records when an order reached each status after it was placed. */
    public const STAGE_DATE_COLUMNS = [
        'processing' => 'processing_at',
        'shipped' => 'shipped_at',
        'completed' => 'completed_at',
        'cancelled' => 'cancelled_at',
        'returned' => 'returned_at',
        'refused' => 'refused_at',
    ];

    protected $casts = [
        'placed_at' => 'datetime',
        'last_items_changed_at' => 'datetime',
        'pricing_revision' => 'integer',
        'shipped_at' => 'datetime',
        'cancelled_at' => 'datetime',
        'processing_at' => 'datetime',
        'completed_at' => 'datetime',
        'returned_at' => 'datetime',
        'refused_at' => 'datetime',
    ];

    /**
     * Every status write goes through the model, so the first time an order reaches a
     * stage is recorded here. A date set in the same save (the fulfillment workflow's
     * shipped_at and cancelled_at) and a date already recorded are kept.
     */
    protected static function booted(): void
    {
        static::saving(function (Cart $cart): void {
            if (! $cart->isDirty('status')) {
                return;
            }

            $column = self::STAGE_DATE_COLUMNS[ApiPresenter::normalizeOrderStatus($cart->status)] ?? null;

            if ($column !== null && ! $cart->isDirty($column) && $cart->getAttribute($column) === null) {
                $cart->setAttribute($column, now());
            }
        });
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function deliveredBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'delivered_by_user_id');
    }

    public function shippedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'shipped_by_user_id');
    }

    public function cancelledBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cancelled_by_user_id');
    }

    /** The visits in which a branch took pieces of this order back and paid the customer. */
    public function returnVisits(): HasMany
    {
        return $this->hasMany(CustomerReturnVisit::class);
    }

    public function refusal(): HasOne
    {
        // The parcel's units (#302) read the order's lines through refusal->cart without a query.
        return $this->hasOne(OrderRefusal::class)->chaperone();
    }

    public function productCarts(): HasMany
    {
        return $this->hasMany(ProductCart::class)->chaperone();
    }

    public function shipping(): HasOne
    {
        return $this->hasOne(Shipping::class);
    }

    /** The customer's rating of the store for this order (ADR 0031). */
    public function storeReview(): HasOne
    {
        return $this->hasOne(RateFeedback::class);
    }
}
