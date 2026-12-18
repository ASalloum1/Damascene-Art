<?php

namespace App\Models;

use App\Jobs\TranslateCategoryName;
use App\Services\shared\ProductNameTranslator;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Category extends Model
{
    use HasFactory;

    protected $appends = ['english_name'];

    // Customers get `english_name`, the name to show in English; the stored translation
    // stays inside (#327, ADR 0038).
    protected $hidden = ['name_en_auto', 'name_en_auto_source', 'name_en_auto_failed_source'];

    protected $fillable = [
        'store_id',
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

    protected static function booted(): void
    {
        // A translation of the Arabic name belongs to that name only.
        static::saving(function (Category $category): void {
            if ($category->isDirty('name') && $category->name_en_auto_source !== $category->name) {
                $category->name_en_auto = null;
                $category->name_en_auto_source = null;
            }
            if ($category->isDirty('name') && $category->name_en_auto_failed_source !== $category->name) {
                $category->name_en_auto_failed_source = null;
            }
        });

        // Saving never waits for the model: the queue translates (ADR 0038, #227).
        static::saved(function (Category $category): void {
            if (($category->wasRecentlyCreated || $category->wasChanged(['name', 'name_en'])) && $category->needsTranslation()) {
                TranslateCategoryName::dispatch($category->id)->afterCommit();
            }
        });
    }

    /**
     * The name shown in the English interface: the staff's, else the translation of the
     * current Arabic name, else null for the Arabic name.
     */
    public function getEnglishNameAttribute(): ?string
    {
        if (filled($this->name_en)) {
            return $this->name_en;
        }

        return filled($this->name_en_auto) && $this->name_en_auto_source === $this->name ? $this->name_en_auto : null;
    }

    /**
     * An Arabic name with no English name of its own, no translation of it yet, and no answer
     * for it that was not a name.
     */
    public function needsTranslation(): bool
    {
        return blank($this->name_en)
            && ProductNameTranslator::isArabic((string) $this->name)
            && ! ($this->name_en_auto_source === $this->name && filled($this->name_en_auto))
            && $this->name_en_auto_failed_source !== $this->name
            && ProductNameTranslator::enabled();
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }
}
