<?php

namespace App\Jobs;

use App\Services\shared\BranchTextTranslator;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class TranslateBranchText implements ShouldBeUniqueUntilProcessing, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 120;

    public int $uniqueFor = 86400;

    public function __construct(
        public readonly int $storeId,
        public readonly string $field,
    ) {
        // A branch save must never wait for the model, even with a synchronous default (#227).
        if (config('queue.default') === 'sync') {
            $this->onConnection('database');
        }
    }

    public function uniqueId(): string
    {
        return $this->storeId.':'.$this->field;
    }

    public function handle(BranchTextTranslator $translator): void
    {
        $translator->translate($this->storeId, $this->field);
    }
}
