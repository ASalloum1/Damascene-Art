<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Vendor extends Model
{
    protected $fillable = [
        'name',
        'normalized_name',
    ];

    public function invoices(): HasMany
    {
        return $this->hasMany(VendorInvoice::class);
    }
}
