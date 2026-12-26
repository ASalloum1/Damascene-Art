<?php

namespace App\ApiDocs;

/**
 * Who may call a route, and what stands in front of it.
 */
final class Access
{
    /**
     * @param  list<array<string, list<string>>>  $security  the OpenAPI security requirement
     * @param  list<array<string, mixed>>  $parameters  what the route needs in its address for this
     * @param  list<Refusal>  $refusals
     */
    public function __construct(
        public readonly string $who,
        public readonly ?string $limit,
        public readonly array $security,
        public readonly array $parameters,
        public readonly array $refusals,
    ) {}
}
