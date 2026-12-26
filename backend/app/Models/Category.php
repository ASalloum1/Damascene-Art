<?php

namespace App\Models;

use App\Jobs\TranslateCategoryName;
use App\Models\Concerns\FoundByProductSearch;
use App\Models\Concerns\TranslatesArabicName;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Category extends Model
{
    use FoundByProductSearch;
    use HasFactory;
    use TranslatesArabicName;

    protected $appends = ['english_name'];

    // Customers get `english_name`, the name to show in English; the stored translation
    // stays inside (#327, ADR 0038).
    protected $hidden = ['name_en_auto', 'name_en_auto_source', 'name_en_auto_failed_source'];

    protected $fillable = [
        'name',
        'name_en',
        'is_active',
        'position',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    protected function queueNameTranslation(): void
    {
        TranslateCategoryName::dispatch($this->id)->afterCommit();
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }
}
