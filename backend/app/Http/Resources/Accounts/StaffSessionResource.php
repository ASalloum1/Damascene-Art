<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** A device the staff member is signed in on. Its id stays here: whoever holds it holds the session. */
class StaffSessionResource extends ApiResource
{
    /** @param object{id: string, user_agent: string|null, last_activity: int} $session */
    public function __construct(private readonly object $session, private readonly string $currentId)
    {
        parent::__construct($session);
    }

    public function toArray(Request $request): array
    {
        return [
            /** The device that asks. */
            'current' => $this->session->id === $this->currentId,
            /**
             * As the browser named itself at sign-in. `null` for a session from before this was kept.
             *
             * @var string|null
             */
            'user_agent' => $this->session->user_agent,
            /** @var string */
            'last_used_at' => Carbon::createFromTimestamp((int) $this->session->last_activity)->toISOString(),
        ];
    }
}
