<?php

namespace App\Models\Concerns;

use App\Services\shared\ArabicNameTranslator;

/**
 * A record whose Arabic `name` has an English name for the English interface: the staff's
 * `name_en`, else the queued translation of the current Arabic name (ADR 0038). Products and
 * categories share it (#327). The model says which job translates it.
 */
trait TranslatesArabicName
{
    /** Queues the translation of the current Arabic name, after the save commits. */
    abstract protected function queueNameTranslation(): void;

    public static function bootTranslatesArabicName(): void
    {
        // A translation of the Arabic name belongs to that name only.
        static::saving(function (self $record): void {
            if ($record->isDirty('name') && $record->name_en_auto_source !== $record->name) {
                $record->name_en_auto = null;
                $record->name_en_auto_source = null;
            }
            if ($record->isDirty('name') && $record->name_en_auto_failed_source !== $record->name) {
                $record->name_en_auto_failed_source = null;
            }
        });

        // Saving never waits for the model: the queue translates (ADR 0038, #227).
        static::saved(function (self $record): void {
            if (($record->wasRecentlyCreated || $record->wasChanged(['name', 'name_en'])) && $record->needsTranslation()) {
                $record->queueNameTranslation();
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
            && ArabicNameTranslator::isArabic((string) $this->name)
            && ! ($this->name_en_auto_source === $this->name && filled($this->name_en_auto))
            && $this->name_en_auto_failed_source !== $this->name
            && ArabicNameTranslator::enabled();
    }
}
