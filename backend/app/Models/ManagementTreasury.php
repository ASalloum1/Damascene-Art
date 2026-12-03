<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ManagementTreasury extends Model
{
    protected $fillable = ['account_key', 'name'];

    public function movements(): HasMany
    {
        return $this->hasMany(TreasuryMovement::class);
    }

    public function withdrawals(): HasMany
    {
        return $this->hasMany(TreasuryWithdrawal::class);
    }
}
