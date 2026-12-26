<?php

namespace App\ApiDocs;

/**
 * One way a route can refuse a request.
 */
final class Refusal
{
    /**
     * @param  list<string>  $messages  what `message` can say; empty when only a real request tells
     * @param  array<string, mixed>  $fields  the answer's other fields, each with its value, or null when it varies
     */
    public function __construct(
        public readonly int $status,
        public readonly array $messages = [],
        public readonly array $fields = [],
    ) {}
}
