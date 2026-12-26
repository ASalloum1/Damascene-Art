<?php

namespace App\Http\Resources;

use Illuminate\Http\Resources\Json\JsonResource;

/**
 * The shape of one thing in our answers, and its name in the API reference.
 *
 * A service resolves it where it reads the records, `XResource::make($record)->resolve()`, so that
 * its queries run inside the same transaction and a failure is answered like any other of the route.
 */
abstract class ApiResource extends JsonResource
{
    /**
     * Without it, Laravel turns an array whose keys are all numbers, such as counts by star, into a list
     * (Illuminate\Http\Resources\ConditionallyLoadsAttributes::removeMissingValues()).
     */
    public bool $preserveKeys = true;
}
