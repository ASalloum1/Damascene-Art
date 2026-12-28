<?php

namespace App\Http\Resources\Scenes;

use App\Http\Resources\ApiResource;
use Illuminate\Http\Request;

/** How many paid pictures a person may still generate. */
class SceneAllowanceResource extends ApiResource
{
    /** @param array{daily_limit: int, remaining: int, resets_at: string|null} $allowance */
    public function __construct(private readonly array $allowance)
    {
        parent::__construct($allowance);
    }

    public function toArray(Request $request): array
    {
        return [
            /**
             * Pictures in 24 hours, shared by every page on which this person generates one.
             *
             * @var int
             */
            'daily_limit' => $this->allowance['daily_limit'],
            /** @var int */
            'remaining' => $this->allowance['remaining'],
            /**
             * When the whole number is there again. `null` before the first picture of the 24 hours.
             *
             * @var string|null
             */
            'resets_at' => $this->allowance['resets_at'],
        ];
    }
}
