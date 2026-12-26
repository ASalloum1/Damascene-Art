<?php

namespace App\ApiDocs;

/**
 * Writes the refusals of a route as OpenAPI answers, one for each status.
 */
final class RefusalAnswers
{
    private const MEANINGS = [
        400 => 'The request cannot be read.',
        401 => 'Nobody is signed in, or the session has ended.',
        403 => 'This account or this browser may not do it.',
        404 => 'The record does not exist, or this account may not see it.',
        409 => 'The current state does not allow it.',
        410 => 'The link or the attempt is over.',
        413 => 'The file is too large.',
        419 => 'The CSRF header is missing or belongs to another session. Get the CSRF cookie again, then repeat the request.',
        422 => 'The fields do not pass the rules.',
        429 => 'Too many requests. The `Retry-After` header says how many seconds to wait.',
        502 => 'Another service gave no usable answer.',
        503 => 'The server cannot do it right now. Try again shortly.',
    ];

    /**
     * @param  list<Refusal>  $refusals
     * @return array<int, array<string, mixed>>
     */
    public static function from(array $refusals): array
    {
        $byStatus = [];
        foreach ($refusals as $refusal) {
            // Any route can fail with a 500; the introduction says so once.
            if ($refusal->status !== 500) {
                $byStatus[$refusal->status][] = $refusal;
            }
        }
        ksort($byStatus);
        foreach ($byStatus as $status => $sameStatus) {
            $byStatus[$status] = self::answer($sameStatus, $status);
        }

        return $byStatus;
    }

    /**
     * @param  list<Refusal>  $refusals
     * @return array<string, mixed>
     */
    private static function answer(array $refusals, int $status): array
    {
        $messages = array_values(array_unique(array_merge(...array_map(fn (Refusal $refusal): array => $refusal->messages, $refusals))));
        $lines = array_map(fn (string $message): string => '- `'.str_replace(['`', "\n"], ["'", ' '], $message).'`', $messages);

        return [
            'description' => implode("\n\n", array_filter([self::MEANINGS[$status] ?? 'The server refuses the request.', implode("\n", $lines)])),
            'content' => ['application/json' => ['schema' => [
                'type' => 'object',
                'properties' => ['message' => ['type' => 'string']] + self::fields($refusals),
            ]]],
        ];
    }

    /**
     * @param  list<Refusal>  $refusals
     * @return array<string, array<string, mixed>|object>
     */
    private static function fields(array $refusals): array
    {
        $fields = [];
        foreach (array_unique(array_merge(...array_map(fn (Refusal $refusal): array => array_keys($refusal->fields), $refusals))) as $field) {
            $values = array_unique(array_map(fn (Refusal $refusal): mixed => $refusal->fields[$field], array_filter($refusals, fn (Refusal $refusal): bool => array_key_exists($field, $refusal->fields))), SORT_REGULAR);
            $fields[$field] = match (true) {
                $field === 'errors' => [
                    'type' => 'object',
                    'description' => 'What is wrong, by field.',
                    'additionalProperties' => ['type' => 'array', 'items' => ['type' => 'string']],
                ],
                array_all($values, fn (mixed $value): bool => is_string($value)) => ['type' => 'string', 'examples' => array_values($values)],
                default => (object) [],
            };
        }

        return $fields;
    }
}
