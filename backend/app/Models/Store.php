<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Store extends Model
{
    use HasFactory;

    public const DEFAULT_HOURS = ['opens' => '10:00', 'closes' => '22:00', 'off' => [5]];

    public const VISIT_FIELDS = ['lat', 'lng', 'opens', 'closes', 'off', 'name_en', 'address_en', 'description_en'];

    protected $hidden = self::VISIT_FIELDS;

    protected $fillable = [
        'store_manager_id',
        'name',
        'kind',
        'system_key',
        'description',
        'email',
        'phone',
        'address',
        ...self::VISIT_FIELDS,
        'status',
    ];

    protected function casts(): array
    {
        return ['lat' => 'float', 'lng' => 'float', 'off' => 'array'];
    }

    public function openingHours(): array
    {
        return [
            'opens' => $this->opens ?? self::DEFAULT_HOURS['opens'],
            'closes' => $this->closes ?? self::DEFAULT_HOURS['closes'],
            'off' => array_values(array_intersect([6, 0, 1, 2, 3, 4, 5], $this->off ?? self::DEFAULT_HOURS['off'])),
        ];
    }

    public function englishDisplay(string $field): string
    {
        return (string) $this->getAttribute($field.'_en');
    }

    public function manager(): BelongsTo
    {
        return $this->belongsTo(StoreManager::class, 'store_manager_id');
    }

    /**
     * The products this location holds: a balance row here, even at 0 (ADR 0043).
     */
    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class, 'store_stock_balances');
    }
}
