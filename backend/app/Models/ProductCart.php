<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductCart extends Model
{
    use HasFactory;

    protected $fillable = [
        'cart_id',
        'count',
        'sum_price',
        'product_id',
        'product_snapshot',
    ];

    protected function casts(): array
    {
        return [
            'product_snapshot' => 'array',
        ];
    }

    public function cart(): BelongsTo
    {
        return $this->belongsTo(Cart::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function allocations(): HasMany
    {
        return $this->hasMany(OrderItemAllocation::class);
    }

    /** Units a branch accepted back in a confirmed return visit (ADR 0011). */
    public function returnAcceptances(): HasMany
    {
        return $this->hasMany(CustomerReturnUnitAcceptance::class);
    }

    /**
     * The ordinals of the units accepted back, so a partly returned order shows them inside it
     * (#297, owner 2026-12-18). Load `returnAcceptances` with the order to keep lists to one query.
     *
     * @return list<int>
     */
    public function returnedOrdinals(): array
    {
        return $this->returnAcceptances->pluck('unit_ordinal')->map(fn ($ordinal): int => (int) $ordinal)->sort()->values()->all();
    }
}
