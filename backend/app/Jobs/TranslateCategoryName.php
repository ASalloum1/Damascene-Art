<?php

namespace App\Jobs;

use App\Services\shared\CategoryNameTranslator;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Translates a category's Arabic name into English in the background (#327, ADR 0038).
 * A failure keeps nothing: the next save of the name, or `categories:translate-names`
 * (hourly), queues it again. The lock ends when the job starts, so a rename during a
 * translation queues the new name instead of being dropped.
 */
class TranslateCategoryName implements ShouldBeUniqueUntilProcessing, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    /** Above CategoryNameTranslator::TIMEOUT, so the worker does not stop a waiting call. */
    public int $timeout = 120;

    /**
     * Without a worker the job waits; a day keeps the hourly run from queueing it again. It
     * translates the name the category has when it runs.
     */
    public int $uniqueFor = 86400;

    public function __construct(
        public readonly int $categoryId,
    ) {}

    public function uniqueId(): string
    {
        return (string) $this->categoryId;
    }

    public function handle(CategoryNameTranslator $translator): void
    {
        $translator->translate($this->categoryId);
    }
}
