<?php

namespace App\Models;

use App\Jobs\TranslateBranchText;
use App\Services\shared\ArabicNameTranslator;
use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Store extends Model
{
    use HasFactory;

    public const DEFAULT_HOURS = ['opens' => '10:00', 'closes' => '22:00', 'off' => [5]];

    public const VISIT_FIELDS = ['lat', 'lng', 'opens', 'closes', 'off', 'name_en', 'address_en', 'description_en'];

    public const BRANCH_TEXTS = ['name', 'address', 'description'];

    /** The longest text the chatbot service translates; longer text stays Arabic. */
    public const TRANSLATABLE_LENGTH = 2000;

    protected $hidden = [
        ...self::VISIT_FIELDS,
        'name_en_auto', 'name_en_auto_source', 'name_en_auto_failed_source',
        'address_en_auto', 'address_en_auto_source', 'address_en_auto_failed_source',
        'description_en_auto', 'description_en_auto_source', 'description_en_auto_failed_source',
    ];

    protected $fillable = [
        'store_manager_id',
        'name',
        'kind',
        'system_key',
        'description',
        'email',
        'phone',
        'landline',
        'address',
        ...self::VISIT_FIELDS,
        'status',
    ];

    /** The one rule for an active location: the presenter's aliases, trimming and null default. */
    public static function statusIsActive(?string $status): bool
    {
        return ApiPresenter::normalizeStoreStatus($status) === 'active';
    }

    public function isActive(): bool
    {
        return self::statusIsActive($this->status);
    }

    public function acceptsAdminStock(): bool
    {
        return $this->kind === 'physical' || $this->system_key === 'central-warehouse';
    }

    public function scopeActive(Builder $query): Builder
    {
        // Classify each stored spelling once with statusIsActive(), so SQL needs no alias list of its own.
        $statuses = $this->newQuery()->distinct()->whereNotNull('status')->pluck('status')
            ->filter(fn (string $status): bool => self::statusIsActive($status));

        return $query->where(fn (Builder $stores) => $stores
            ->whereNull('stores.status')
            ->orWhereIn('stores.status', $statuses));
    }

    protected static function booted(): void
    {
        static::updating(function (Store $store): void {
            foreach (self::BRANCH_TEXTS as $field) {
                if ($store->isDirty($field)) {
                    $store->setAttribute($field.'_en_auto', null);
                    $store->setAttribute($field.'_en_auto_source', null);
                    $store->setAttribute($field.'_en_auto_failed_source', null);
                }
            }
        });

        // ADR 0038: a save queues only new or changed text; `branches:translate-texts` retries the rest hourly.
        static::created(fn (Store $store) => $store->queueTranslations(self::BRANCH_TEXTS));
        static::updated(fn (Store $store) => $store->queueTranslations(array_filter(
            self::BRANCH_TEXTS,
            fn (string $field): bool => $store->wasChanged([$field, $field.'_en']),
        )));
    }

    /** @param  list<string>  $fields */
    private function queueTranslations(array $fields): void
    {
        foreach ($fields as $field) {
            if ($this->needsTranslation($field)) {
                TranslateBranchText::dispatch($this->id, $field)->afterCommit();
            }
        }
    }

    protected function casts(): array
    {
        return ['lat' => 'float', 'lng' => 'float', 'off' => 'array'];
    }

    /** @return array{opens: string, closes: string, off: list<int>} */
    public function openingHours(): array
    {
        return [
            'opens' => $this->opens ?? self::DEFAULT_HOURS['opens'],
            'closes' => $this->closes ?? self::DEFAULT_HOURS['closes'],
            'off' => array_values(array_intersect([6, 0, 1, 2, 3, 4, 5], $this->off ?? self::DEFAULT_HOURS['off'])),
        ];
    }

    /**
     * Arabic text with no English of its own, no translation of it yet, and no earlier answer for it
     * that was unusable. Skip further paid attempts until the text changes (ADR 0038).
     */
    public function needsTranslation(string $field): bool
    {
        $text = (string) $this->getAttribute($field);

        return in_array($field, self::BRANCH_TEXTS, true)
            && ($this->kind ?? 'physical') === 'physical'
            && ArabicNameTranslator::enabled()
            && blank($this->englishDisplay($field))
            && $this->getAttribute($field.'_en_auto_failed_source') !== $text
            && mb_strlen($text) <= self::TRANSLATABLE_LENGTH
            && preg_match('/(?=\p{L})\p{Arabic}/u', $text) === 1;
    }

    /**
     * The name in an English sentence: the two system locations by their kind, as storeDisplayName.mjs
     * names them, and a branch by its English name where it has one (ADR 0038).
     */
    public function englishName(): string
    {
        return match ($this->kind) {
            'online' => 'Online Store',
            'warehouse' => 'Central Warehouse',
            default => $this->englishDisplay('name') ?: (string) $this->name,
        };
    }

    public function englishDisplay(string $field): string
    {
        $written = $this->getAttribute($field.'_en');
        if (filled($written)) {
            return $written;
        }

        return $this->getAttribute($field.'_en_auto_source') === $this->getAttribute($field)
            ? (string) $this->getAttribute($field.'_en_auto')
            : '';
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
