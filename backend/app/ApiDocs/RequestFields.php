<?php

namespace App\ApiDocs;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\NodeFinder;
use RuntimeException;
use Throwable;

/**
 * The fields a route takes, as validation rules, read from the code it can run.
 */
final class RequestFields
{
    /** @var array<string, array<string, list<string>>> the texts each method was called with, by method and parameter */
    private array $fieldNames = [];

    public function __construct(private AppCode $code) {}

    /**
     * @return array<string, mixed> rules by field, as the validator gets them
     *
     * @throws RuntimeException when a rule cannot be read, so the page never leaves one out in silence
     */
    public function of(string $class, string $action): array
    {
        $checked = [[], []];
        $unchecked = [];
        $action = $this->code->method($class, $action);
        $reachable = $action ? $this->code->reachableFrom($action) : [];
        $this->fieldNames = [];
        foreach ($action->node->params ?? [] as $parameter) {
            if ($parameter->type instanceof Node\Name && is_a($parameter->type->toString(), FormRequest::class, true)
                && $rules = $this->code->method($parameter->type->toString(), 'rules')) {
                $checked[0][] = $this->read((new NodeFinder)->findFirstInstanceOf([$rules->node], Node\Stmt\Return_::class)->expr, $rules);
            }
        }
        foreach ($reachable as $method) {
            foreach ($this->code->callsIn($method) as $call) {
                foreach ($call->arguments() as $parameter => $argument) {
                    if ($argument instanceof Node\Scalar\String_) {
                        $this->fieldNames[$call->target->id()][$call->target->parameterName($parameter)][] = $argument->value;
                    }
                }
            }
        }
        foreach ($reachable as $method) {
            foreach ($this->code->callNodesIn($method) as $call) {
                if ($rules = $this->rulesArgument($call, $method)) {
                    $isPartOfCases = $this->code->isPartOfCases($call);
                    $checked[(int) $isPartOfCases][] = $this->read($rules, $method, $isPartOfCases);
                }
                $unchecked += $this->readWithoutRules($call, $method);
            }
            foreach ($this->code->callsIn($method) as $call) {
                foreach ($call->arguments() as $parameter => $argument) {
                    if ($argument instanceof Expr\MethodCall && $argument->args === [] && $argument->name instanceof Node\Identifier
                        && $argument->name->name === 'query' && $this->isRequest($argument->var, $method)) {
                        $unchecked += array_fill_keys($this->filters($call->target, $parameter), ['string']);
                    }
                }
            }
        }

        // What is checked in every case says more than what is checked in one of them, and the first
        // check, in the controller, more than a later one.
        return array_filter(array_merge([], ...array_reverse([...$checked[0], ...$checked[1]]))) + $unchecked;
    }

    /** Whether the code checks the request, and so can answer that a field is wrong. */
    public function areChecked(string $class, string $action): bool
    {
        $action = $this->code->method($class, $action);

        return array_any($action ? $this->code->reachableFrom($action) : [], fn (AppMethod $method): bool => array_any(
            $this->code->callNodesIn($method),
            fn (Expr\CallLike $call): bool => $this->rulesArgument($call, $method) !== null,
        ));
    }

    /**
     * A single value the code takes straight from the request, such as `$request->integer('page')`, or
     * through a helper that gets the field's name, such as `self::text($request, 'state')`.
     *
     * @return array<string, list<string>>
     */
    private function readWithoutRules(Expr\CallLike $call, AppMethod $method): array
    {
        if ($call instanceof Expr\StaticCall && $call->class instanceof Node\Name && $call->class->getLast() === 'Broadcast' && $call->name instanceof Node\Identifier && $call->name->name === 'auth') {
            return ['channel_name' => ['required', 'string'], 'socket_id' => ['required', 'string']]; // what Laravel reads there
        }
        if (! $call instanceof Expr\MethodCall || ! $call->name instanceof Node\Identifier || ! $this->isRequest($call->var, $method)) {
            return [];
        }
        $rule = match ($call->name->name) {
            'input', 'query', 'string', 'str', 'filled' => 'string',
            'integer' => 'integer',
            'boolean' => 'boolean',
            'file' => 'file',
            default => null,
        };
        $field = $call->args[0]->value ?? null;

        return $rule ? array_fill_keys(match (true) {
            $field instanceof Node\Scalar\String_ => [$field->value],
            $field instanceof Expr\Variable => $this->fieldNames[$method->id()][$field->name] ?? [],
            default => [],
        }, [$rule]) : [];
    }

    /**
     * The keys a method reads from the query string it was handed as an array.
     *
     * @return list<string>
     */
    private function filters(AppMethod $method, int|string $parameter): array
    {
        $variable = $method->parameterName($parameter);
        $isFilters = fn (?Node $node): bool => $node instanceof Expr\Variable && $node->name === $variable;
        $keys = [];
        foreach ((new NodeFinder)->findInstanceOf([$method->node], Expr\ArrayDimFetch::class) as $read) {
            if ($isFilters($read->var) && $read->dim instanceof Node\Scalar\String_) {
                $keys[] = $read->dim->value;
            }
        }
        foreach ($this->code->callsIn($method) as $call) {
            foreach ($call->arguments() as $parameter => $argument) {
                if ($isFilters($argument)) {
                    $keys = [...$keys, ...$this->filters($call->target, $parameter)];
                }
            }
        }

        return array_values(array_unique($keys));
    }

    /** The rules a call checks the whole request with, if it does so. */
    private function rulesArgument(Expr\CallLike $call, AppMethod $method): ?Expr
    {
        if ($call instanceof Expr\MethodCall && $call->name instanceof Node\Identifier) {
            return match ($call->name->name) {
                'validate' => $this->isRequest($call->var, $method) ? $call->args[0]->value : null,
                'validateApiRequest' => $call->args[1]->value,
                default => null,
            };
        }
        if ($call instanceof Expr\StaticCall && $call->name instanceof Node\Identifier && $call->class instanceof Node\Name
            && ($call->class->toString() === Validator::class && $call->name->name === 'make' || $call->name->name === 'validate')
            && ($call->args[0]->value ?? null) instanceof Expr\MethodCall && $this->isRequest($call->args[0]->value->var, $method)) {
            $rules = $call->args[1]->value;

            // The helper behind validateApiRequest() gets its rules from the call above.
            return $rules instanceof Expr\Variable && ! $this->code->assignedTo($rules->name, $call, $method) ? null : $rules;
        }

        return null;
    }

    private function isRequest(Expr $expression, AppMethod $method): bool
    {
        return is_a((string) $this->code->classOf($expression, $method), Request::class, true);
    }

    /** @return array<string, list<mixed>|null> */
    private function read(Expr $rules, AppMethod $method, bool $hasCases = false): array
    {
        if ($rules instanceof Expr\Variable && is_string($rules->name) && $assigned = $this->code->assignedTo($rules->name, $rules, $method)) {
            return $this->read($assigned, $method, $hasCases);
        }
        if (! $rules instanceof Expr\Array_) {
            return array_map(fn (string|array $rules): ?array => FieldRules::told($rules, $hasCases), $this->value($rules, $method));
        }
        $read = [];
        foreach ($rules->items as $item) {
            if ($item->unpack) {
                $read = [...$read, ...$this->read($item->value, $method, $hasCases)];
            } elseif ($item->key) {
                $read[$this->value($item->key, $method)] = $this->rulesOf($item, $method, $hasCases);
            }
        }

        return $read;
    }

    /** @return list<mixed>|null */
    private function rulesOf(Node\ArrayItem $field, AppMethod $method, bool $hasCases): ?array
    {
        $rules = $field->value;
        $hasChoice = array_any(
            (new NodeFinder)->findInstanceOf([$rules], Expr\Ternary::class),
            fn (Expr\Ternary $choice): bool => $choice->if && $this->isRequired($choice->if, $method) !== $this->isRequired($choice->else, $method),
        );
        $value = $this->value($rules, $method);
        if ($rules instanceof Expr\Ternary && $rules->if && $value === ['exclude']) {
            $value = $this->value($rules->if, $method);
        }
        $comment = preg_replace('/^\s*\/?\*+\/?|\*\/\s*$/m', '', $field->getDocComment()?->getText() ?? '');

        if ($hasChoice) {
            $value = [...(array) $value, 'required']; // whichever case the line above gave
        }
        // Where the whole check belongs to some cases, a part of a sent field is still required.
        $isPartOfAnother = str_contains((string) $this->value($field->key, $method), '.');

        return FieldRules::told($value, $hasCases && ! $isPartOfAnother || $hasChoice, Str::squish((string) $comment));
    }

    private function isRequired(Expr $rules, AppMethod $method): bool
    {
        return in_array('required', (array) $this->value($rules, $method), true);
    }

    private function value(Expr $expression, AppMethod $method): mixed
    {
        try {
            return $this->code->value($expression, $method);
        } catch (Throwable $exception) {
            throw new RuntimeException("The API reference cannot read a validation rule of {$method->id()}, line {$expression->getStartLine()}: {$exception->getMessage()}", previous: $exception);
        }
    }
}
