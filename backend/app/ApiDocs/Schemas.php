<?php

namespace App\ApiDocs;

use Illuminate\Support\Str;
use stdClass;

/**
 * Reads and corrects the schemas that Scramble makes of fields and answers.
 */
final class Schemas
{
    /**
     * JSON with its objects as arrays, except the empty one: `{}` and `[]` say different things.
     */
    public static function decoded(string $json): mixed
    {
        $asArrays = function (mixed $part) use (&$asArrays): mixed {
            return is_array($part) || $part instanceof stdClass && $part != new stdClass ? array_map($asArrays, (array) $part) : $part;
        };

        return $asArrays(json_decode($json, flags: JSON_THROW_ON_ERROR));
    }

    /**
     * @param  array<mixed>  $part
     * @return array<mixed>
     */
    public static function tidied(array $part): array
    {
        $part = array_map(fn (mixed $inner): mixed => is_array($inner) ? self::tidied($inner) : $inner, $part);
        // Scramble writes the numbers of an `in:` rule as texts (its InRule).
        if (($part['type'] ?? null) === 'integer' && isset($part['enum'])) {
            $part['enum'] = array_map(intval(...), $part['enum']);
        }
        // PHP says «array» for a list and for a set of named values alike.
        if (in_array('array', (array) ($part['type'] ?? null), true) && ($part['items'] ?? null) == new stdClass) {
            unset($part['items']);
            $part['type'] = [...(array) $part['type'], 'object'];
        }

        // A list written item by item in the code is a list all the same.
        if (isset($part['prefixItems'])) {
            $part['items'] = self::anyOf($part['prefixItems']);
            unset($part['prefixItems'], $part['minItems'], $part['maxItems'], $part['additionalItems']);
        }

        return $part;
    }

    /**
     * One schema for several values: the same shape once, whatever words were written into it.
     *
     * @param  non-empty-list<array<string, mixed>|stdClass>  $schemas
     * @return array<string, mixed>|stdClass
     */
    private static function anyOf(array $schemas): array|stdClass
    {
        $withoutValues = function (array|stdClass $schema) use (&$withoutValues): array|stdClass {
            return is_array($schema)
                ? array_map(fn (mixed $part): mixed => is_array($part) ? $withoutValues($part) : $part, array_diff_key($schema, ['const' => 0, 'enum' => 0]))
                : $schema;
        };
        $shapes = array_values(array_unique(array_map($withoutValues, $schemas), SORT_REGULAR));

        return match (true) {
            count($schemas) === 1 => $schemas[0],
            count($shapes) === 1 => $shapes[0],
            default => ['anyOf' => $shapes],
        };
    }

    /**
     * Names the parts of an answer that the page cannot describe, because the code does not say what
     * they hold.
     *
     * @param  array<int|string, mixed>  $answers
     * @param  array<string, array<string, mixed>>  $named  the shapes that a `$ref` points to
     */
    public static function openPartsOf(array $answers, array $named): ?string
    {
        $open = [];
        $look = function (mixed $schema, string $path) use (&$look, &$open, &$named): void {
            $schema = (array) $schema;
            if (isset($schema['$ref'])) {
                $name = Str::afterLast($schema['$ref'], '/');
                [$shape, $named[$name]] = [$named[$name], ['type' => 'null']]; // read once, also when it holds itself
                $look($shape, $path);
                $named[$name] = $shape;

                return;
            }
            $types = (array) ($schema['type'] ?? []);
            $isKnown = $types !== [] || isset($schema['anyOf']);
            if (! $isKnown || in_array('array', $types, true) && ! isset($schema['items']) || in_array('object', $types, true) && ! isset($schema['properties']) && ! isset($schema['additionalProperties'])) {
                $open[] = $path === '' ? 'the whole answer' : "`$path`";
            }
            if (($schema['additionalProperties'] ?? null) == new stdClass) { // the code only says «some array»
                $open[] = (isset($schema['properties']) ? 'more of ' : '').($path === '' ? 'the whole answer' : "`$path`");
            }
            foreach ($schema['anyOf'] ?? [] as $choice) {
                $look($choice, $path);
            }
            foreach ($schema['properties'] ?? [] as $key => $part) {
                $look($part, ltrim("$path.$key", '.'));
            }
            if (isset($schema['items'])) {
                $look($schema['items'], $path.'[]');
            }
        };
        foreach ($answers as $answer) {
            if (isset($answer['content']['application/json'])) {
                $look($answer['content']['application/json']['schema'] ?? [], '');
            }
        }

        return $open === [] ? null : '**Not described yet:** '.implode(', ', array_unique($open)).'.';
    }

    /**
     * The values in an answer come from the lines that write them, and another line may write another
     * value. So they are examples, not the whole list.
     *
     * @param  array<mixed>  $answer
     * @return array<mixed>
     */
    public static function withValuesAsExamples(array $answer): array
    {
        if (isset($answer['type']) && is_string($answer['type']) && (array_key_exists('const', $answer) || is_array($answer['enum'] ?? null))) {
            $answer['examples'] = $answer['enum'] ?? [$answer['const']];
            unset($answer['const'], $answer['enum']);
        }

        return array_map(fn (mixed $part): mixed => is_array($part) ? self::withValuesAsExamples($part) : $part, $answer);
    }
}
