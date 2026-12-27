<?php

namespace App\Services\restorations;

use App\Events\RestorationUpdated;
use App\Models\Restoration;
use App\Support\RestorationStatus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Tells the owner's open pages about a change, once it is committed. A broadcast that fails changes
 * nothing: the page shows the state on its next load.
 */
class RestorationAnnouncer
{
    public function announce(Restoration $restoration, RestorationStatus $status): void
    {
        DB::afterCommit(function () use ($restoration, $status): void {
            try {
                broadcast(new RestorationUpdated($restoration->customer->user, $restoration->id, $status));
            } catch (Throwable $exception) {
                Log::error('RestorationAnnouncer.announce: the open pages were not told.', [
                    'restoration_id' => $restoration->id,
                    'exception_class' => $exception::class,
                ]);
            }
        });
    }
}
