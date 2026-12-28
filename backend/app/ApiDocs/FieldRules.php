<?php

namespace App\ApiDocs;

use App\Rules\NotUncategorizedName;
use App\Rules\UniqueEmail;
use Closure;
use Dedoc\Scramble\Support\Generator\Types\ArrayType;
use Dedoc\Scramble\Support\Generator\Types\MixedType;
use Dedoc\Scramble\Support\Generator\Types\Type;
use Illuminate\Support\Str;
use Illuminate\Validation\ConditionalRules;
use Illuminate\Validation\Rules\ExcludeIf;
use Illuminate\Validation\Rules\Exists;
use Illuminate\Validation\Rules\In;
use Illuminate\Validation\Rules\ProhibitedIf;
use Illuminate\Validation\Rules\RequiredIf;
use Illuminate\Validation\Rules\Unique;
use ReflectionFunction;
use RuntimeException;

/**
 * The rules of one field, told in a way that Scramble reads right.
 *
 * Scramble calls a field required as soon as it sees `required`, also when another rule or a branch of
 * the code says that it is needed only in some cases (its RulesMapper::required()). Here such a field is
 * optional, and a sentence says when it is needed. A sentence also tells each rule that Scramble leaves
 * out. It comes from the rule itself, or from the PHPDoc comment above the field or the check in our code.
 */
final class FieldRules
{
    /** What Scramble shows by itself (its RulesMapper and RuleTransformers), and what only orders the checks. */
    private const SHOWN = [
        'accepted', 'array', 'bail', 'between', 'boolean', 'confirmed', 'distinct', 'email', 'exclude', 'file', 'image', 'in',
        'integer', 'list', 'max', 'min', 'missing', 'nullable', 'numeric', 'present', 'prohibited', 'required', 'size', 'sometimes',
        'string', 'uuid',
    ];

    /**
     * @param  string|array<mixed>  $rules  as the validator gets them
     * @param  bool  $hasCases  whether the code around these rules uses them only in some cases
     * @return list<mixed>|null null for a field that the route always refuses
     *
     * @throws RuntimeException for a rule this class has no words for, so none is left out in silence
     */
    public static function told(string|array $rules, bool $hasCases, string $comment = ''): ?array
    {
        $rules = is_string($rules) ? explode('|', $rules) : array_values($rules);
        $told = array_values(array_filter($rules, fn (mixed $rule): bool => ! $rule instanceof ExcludeIf && ! $rule instanceof RequiredIf && ! $rule instanceof ProhibitedIf));
        $sentences = array_filter(array_map(fn (mixed $rule): ?string => self::sentence($rule, $comment), $rules));
        $hasCases = $hasCases || count($told) < count($rules) || array_any($rules, fn (mixed $rule): bool => is_string($rule) && Str::startsWith($rule, 'exclude_'));
        if (in_array($rules, [['prohibited'], ['missing']], true) || ! $hasCases && array_intersect(['prohibited', 'missing'], array_filter($told, is_string(...)))) {
            return null;
        }
        $told = array_values(array_filter($told, fn (mixed $rule): bool => ! $rule instanceof ConditionalRules)); // Scramble's RulesMapper::conditionalRules() would show them for every case
        if (in_array('list', $told, true)) {
            $told[] = 'array'; // Scramble's RulesMapper does not know the other rule
        }
        if ($hasCases) {
            $isRequiredThen = array_any($rules, fn (mixed $rule): bool => $rule instanceof RequiredIf || in_array($rule, ['required', 'present'], true));
            $told = ['sometimes', ...array_filter($told, fn (mixed $rule): bool => ! in_array($rule, ['sometimes', 'required', 'present', 'prohibited', 'exclude'], true))];
            if ($comment === '' && $isRequiredThen) {
                $sentences[] = array_any($rules, fn (mixed $rule): bool => is_string($rule) && Str::startsWith($rule, 'exclude_')) ? 'Required then.' : 'Required only in some cases.';
            }
        }
        $sentences = array_unique(array_filter([$comment, ...$sentences]));

        return $sentences === [] ? $told : [...$told, new self(implode(' ', $sentences))];
    }

    /** A list whose items only our code checks. Scramble would call them texts (its ArrayType). */
    public static function listOfAnything(): self
    {
        return new self(anyItems: true);
    }

    private function __construct(private string $note = '', private bool $anyItems = false) {}

    /** Scramble asks a rule that has this method what it adds to the field (its RuleSetToSchemaTransformer). */
    public function docs(Type $field): Type
    {
        if ($this->anyItems && $field instanceof ArrayType) {
            $field->setItems(new MixedType);
        }

        return $field->setDescription(trim("$field->description $this->note"));
    }

    /** What Scramble does not show of a rule, in words. */
    private static function sentence(mixed $rule, string $comment): ?string
    {
        if ($rule instanceof Closure) {
            return AppCode::comment((string) (new ReflectionFunction($rule))->getDocComment())
                ?: throw new RuntimeException('A check that is a function needs a PHPDoc comment on it that says what it wants, for the API reference.');
        }
        if ($rule instanceof Exists || is_string($rule)) {
            return self::sentenceOf((string) $rule, $comment);
        }

        return match (true) {
            $rule instanceof In, $rule instanceof RequiredIf, $rule instanceof ExcludeIf, $rule instanceof ProhibitedIf => null,
            $rule instanceof Unique, $rule instanceof UniqueEmail => 'It must not be in use yet.',
            $rule instanceof NotUncategorizedName => 'Not a name that stands for products without a category.',
            $rule instanceof ConditionalRules => self::saidIn($comment, 'Rule::when()'),
            default => throw new RuntimeException('The API reference has no words for the rule '.get_debug_type($rule).'.'),
        };
    }

    private static function sentenceOf(string $rule, string $comment): ?string
    {
        [$name, $parameters] = explode(':', $rule, 2) + [1 => ''];
        if ($name === 'regex') {
            return Str::endsWith($parameters, '/i') ? 'Small and capital letters are the same here.' : null; // Scramble's RegexRule shows the rest
        }
        if ($rule === 'not_regex:/\x00/') {
            return 'No null characters.';
        }
        $parameters = array_map(fn (string $parameter): string => trim($parameter, '"'), explode(',', $parameters));
        $other = '`'.Str::afterLast($parameters[0], '.').'`';
        $words = fn (array $values): string => Str::replaceLast(', ', ' or ', implode(', ', array_map(fn (string $value): string => "`$value`", $values)));
        $values = $words(array_slice($parameters, 1));

        return match ($name) {
            'exclude_unless' => "Only when $other is $values.",
            'exclude_if' => "Ignored when $other is $values.",
            'prohibited_unless' => "Allowed only when $other is $values.",
            'required_if' => "Required when $other is $values.",
            'required_unless' => "Required unless $other is $values.",
            'required_with', 'present_with' => "Required together with $other.",
            'required_without' => "Required without $other.",
            'required_without_all' => 'Required without '.$words($parameters).'.',
            'prohibits' => "Not together with $other.",
            'missing_with' => 'Not together with '.$words($parameters).'.',
            'after_or_equal' => "Not before $other.",
            'after' => self::saidIn($comment, $name), // it holds the date of this day
            'gt' => "More than $parameters[0].",
            'decimal' => "At most $parameters[1] decimal places.",
            'exists' => "The `$parameters[1]` of one of the `$parameters[0]`".(isset($parameters[2]) ? " whose `$parameters[2]` is `$parameters[3]`" : '').'.',
            'mimes' => 'A file of the type '.$words($parameters).'.',
            'mimetypes' => null, // each of our fields that has it says the same with `mimes`
            'date_format' => match ($parameters[0]) {
                'Y-m-d' => null, // Scramble's RulesMapper::date() shows this one
                'H:i' => 'Hours and minutes, such as `09:30`.',
            },
            default => in_array($name, self::SHOWN, true) ? null : throw new RuntimeException("The API reference has no words for the rule «{$name}»."),
        };
    }

    /** For a rule that only our own comment can explain. */
    private static function saidIn(string $comment, string $rule): null
    {
        return $comment === '' ? throw new RuntimeException("A field with $rule needs a PHPDoc comment above it that says what the rule wants, for the API reference.") : null;
    }
}
