<?php

namespace App\Models;

use App\Support\DomesticDelivery;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Address extends Model
{
    use HasFactory;

    protected $fillable = [
        'customer_id',
        'country',
        'street',
        'city',
        'zip_code',
    ];

    protected $appends = ['is_domestic'];

    /** Checkout says how an order to this address is shipped and paid before there is an order. */
    protected function isDomestic(): Attribute
    {
        return Attribute::get(fn (): bool => DomesticDelivery::isSyria($this->country));
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }
}
