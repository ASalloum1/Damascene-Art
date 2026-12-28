<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use Illuminate\Http\Request;

/** What stopping an account ends, and what it leaves. */
class AccountDisableImpactResource extends ApiResource
{
    /** @param array{open_sessions: int, paired_phones: int, waiting: array<string, int>|null} $impact */
    public function __construct(private readonly array $impact)
    {
        parent::__construct($impact);
    }

    public function toArray(Request $request): array
    {
        return [
            // Signed-in browsers. Each of them ends at once.
            'open_sessions' => $this->impact['open_sessions'],
            // Phones that scan for the till under this account. They have to be paired again.
            'paired_phones' => $this->impact['paired_phones'],
            /**
             * What waits for this manager, under the same names as `workbench.counts` of their home page.
             * `null` for other roles, and for a manager without a store.
             *
             * @var array<string, int>|null
             */
            'waiting' => $this->impact['waiting'],
        ];
    }
}
