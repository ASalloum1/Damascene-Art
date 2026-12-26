<?php

namespace App\Console\Commands;

use App\Services\restorations\RestorationLine;
use App\Services\restorations\RestorationPictures;
use App\Services\restorations\RestorationRequestPictures;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

/** What a broken-off request, delete or queue job left undone (#414, ADR 0060). */
class TidyRestorations extends Command
{
    protected $signature = 'restorations:tidy';

    protected $description = "Start the restorations' line again if it stopped, and delete pictures that belong to no restoration and no request";

    public function handle(RestorationLine $line, RestorationPictures $pictures, RestorationRequestPictures $requestPictures): int
    {
        $line->startIfStopped();
        $deleted = $pictures->deleteLeftovers() + $requestPictures->deleteLeftovers();
        if ($deleted > 0) {
            Log::info('TidyRestorations.handle: deleted pictures that belonged to nobody.', ['folders' => $deleted]);
        }
        $this->info('Deleted '.$deleted.' folders that belonged to nobody.');

        return self::SUCCESS;
    }
}
