<?php

namespace App\Console\Commands;

use App\Services\shared\ProductImageCleanupService;
use Illuminate\Console\Command;

class CleanupProductImages extends Command
{
    protected $signature = 'product-images:cleanup {--limit=100 : Maximum product image cleanup tasks to process}';

    protected $description = 'Retry cleanup of private drafts and unreferenced product images';

    public function __construct(private readonly ProductImageCleanupService $cleanupService)
    {
        parent::__construct();
    }

    public function handle(): int
    {
        $limit = filter_var($this->option('limit'), FILTER_VALIDATE_INT);
        if (! is_int($limit) || $limit < 1 || $limit > 1000) {
            $this->error('The limit must be between 1 and 1000.');

            return self::INVALID;
        }

        $result = $this->cleanupService->drain($limit);
        if ($result['locked']) {
            $this->comment('Another product image cleanup is running.');

            return self::SUCCESS;
        }
        if ($result['failed'] > 0) {
            $this->error("{$result['failed']} product image cleanup task(s) remain pending.");

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
