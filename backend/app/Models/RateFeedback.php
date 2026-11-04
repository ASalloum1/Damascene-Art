<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class RateFeedback extends Model
{
    use HasFactory;

    protected $table = 'rate_feedbacks';

    protected $fillable = [
        'customer_id',
        'feedback',
        'rate',
        'status',
    ];

    public function customer(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }
}
