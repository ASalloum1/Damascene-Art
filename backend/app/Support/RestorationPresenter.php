<?php

namespace App\Support;

use App\Models\Restoration;

/** A restoration as its owner's pages get it. */
class RestorationPresenter
{
    /**
     * @return array<string, mixed>
     *
     * @scramble-return array{
     *     id: int, status: string, reason: string|null, damage_share: float|null, width: int, height: int,
     *     corners: list<list<float>>|null, photo_url: string, mask_url: string, proposal_url: string|null,
     *     request_id: int|null, created_at: string|null, finished_at: string|null,
     * }
     */
    public static function forOwner(Restoration $restoration): array
    {
        $pictures = "/api/customers/restorations/{$restoration->id}/pictures/";

        return [
            'id' => $restoration->id,
            'status' => $restoration->status->value,
            'reason' => $restoration->reason,
            'damage_share' => $restoration->damage_share,
            'width' => $restoration->width,
            'height' => $restoration->height,
            'corners' => $restoration->corners,
            'photo_url' => $pictures.'photo',
            'mask_url' => $pictures.'mask',
            'proposal_url' => $restoration->proposal === null ? null : $pictures.'proposal',
            // The request it was sent to the store as (GET special-orders/{id}), or null: it is sent once.
            'request_id' => $restoration->request?->id,
            'created_at' => $restoration->created_at?->toISOString(),
            'finished_at' => $restoration->finished_at?->toISOString(),
        ];
    }
}
