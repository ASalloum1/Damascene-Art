<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Support\Generator\Types\Type;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\ExcludeIf;
use Illuminate\Validation\Rules\ProhibitedIf;
use Illuminate\Validation\Rules\RequiredIf;

/**
 * The rules of one field, told in a way that Scramble reads right.
 *
 * Scramble calls a field required as soon as it sees `required`, also when another rule or a branch of
 * the code says that it is needed only in some cases. Here such a field is optional, and a sentence
 * says when it is needed: from the rule itself, or from the PHPDoc comment above it in our code.
 */
final class FieldRules
{
    /**
     * @param  string|array<mixed>  $rules  as the validator gets them
     * @param  bool  $hasCases  whether the code around these rules uses them only in some cases
     * @return list<mixed>|null null for a field that the route always refuses
     */
    public static function told(string|array $rules, bool $hasCases, string $comment = ''): ?array
    {
        $rules = is_string($rules) ? explode('|', $rules) : array_values($rules);
        $told = array_values(array_filter($rules, fn (mixed $rule): bool => ! $rule instanceof ExcludeIf && ! $rule instanceof RequiredIf && ! $rule instanceof ProhibitedIf));
        $sentences = array_filter(array_map(fn (mixed $rule): ?string => is_string($rule) ? self::sentence($rule) : null, $rules));
        $hasCases = $hasCases || count($told) < count($rules) || array_any($rules, fn (mixed $rule): bool => is_string($rule) && Str::startsWith($rule, 'exclude_'));
        if (! $hasCases && array_intersect(['prohibited', 'missing'], array_filter($told, is_string(...)))) {
            return null;
        }
        if (in_array('list', $told, true)) {
            $told[] = 'array'; // Scramble does not know the other rule
        }
        if ($hasCases) {
            $isRequiredThen = array_any($rules, fn (mixed $rule): bool => $rule instanceof RequiredIf || in_array($rule, ['required', 'present'], true));
            $told = ['sometimes', ...array_filter($told, fn (mixed $rule): bool => ! in_array($rule, ['sometimes', 'required', 'present', 'prohibited', 'exclude'], true))];
            if ($comment === '' && $isRequiredThen) {
                $sentences[] = $sentences === [] ? 'Required only in some cases.' : 'Required then.';
            }
        }
        $sentences = array_unique(array_filter([$comment, ...$sentences]));

        return $sentences === [] ? $told : [...$told, new self(implode(' ', $sentences))];
    }

    private function __construct(private string $note) {}

    /** Scramble asks a rule that has this method what it adds to the field. */
    public function docs(Type $field): Type
    {
        return $field->setDescription(trim("$field->description $this->note"));
    }

    /** What a rule that looks at another field says, in words. */
    private static function sentence(string $rule): ?string
    {
        [$name, $parameters] = explode(':', $rule, 2) + [1 => ''];
        $parameters = explode(',', $parameters);
        $other = '`'.Str::afterLast($parameters[0], '.').'`';
        $values = Str::replaceLast(', ', ' or ', implode(', ', array_map(fn (string $value): string => "`$value`", array_slice($parameters, 1))));

        return match ($name) {
            'exclude_unless' => "Only when $other is $values.",
            'exclude_if' => "Ignored when $other is $values.",
            'prohibited_unless' => "Allowed only when $other is $values.",
            'required_if' => "Required when $other is $values.",
            'required_unless' => "Required unless $other is $values.",
            'required_with' => "Required together with $other.",
            'required_without' => "Required without $other.",
            'prohibits' => "Not together with $other.",
            default => null,
        };
    }
}
