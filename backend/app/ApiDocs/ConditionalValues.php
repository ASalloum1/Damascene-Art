<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\Definition\FunctionLikeAstDefinition;
use Dedoc\Scramble\Infer\Extensions\ExpressionTypeInferExtension;
use Dedoc\Scramble\Infer\Scope\Scope;
use Dedoc\Scramble\Support\Type\ArrayItemType_;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\Union;
use Dedoc\Scramble\Support\Type\UnknownType;
use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\Node\Expr\ArrayDimFetch;
use PhpParser\Node\Expr\Assign;
use PhpParser\Node\Expr\Variable;
use PhpParser\Node\Scalar\String_;
use PhpParser\Node\Stmt\Expression;
use PhpParser\Node\Stmt\If_;
use PhpParser\Node\Stmt\Return_;
use PhpParser\NodeFinder;
use WeakMap;

/**
 * What a variable holds after an `if`. Scramble reads the lines one after another as if all of them
 * always run (its Scope::getVariableType()): the last branch wins, and a key that only some answers have
 * looks as if all had it.
 */
class ConditionalValues implements ExpressionTypeInferExtension
{
    /** @var WeakMap<Node, array<string, list<If_>>> by function: the `if`s that write to a variable */
    private WeakMap $conditions;

    /** @var WeakMap<Scope, array<string, true>> by reading of a function: the variables already corrected after an `if` */
    private WeakMap $corrected;

    public function __construct()
    {
        $this->conditions = new WeakMap;
        $this->corrected = new WeakMap;
    }

    public function getType(Expr $node, Scope $scope): ?Type
    {
        $function = $scope->functionDefinition();
        if (! $node instanceof Variable || ! is_string($name = $node->name) || ! $function instanceof FunctionLikeAstDefinition) {
            return null;
        }
        $this->conditions[$function->getAstNode()] ??= $this->conditionsIn($function->getAstNode());

        foreach ($this->conditions[$function->getAstNode()][$name] ?? [] as $if) {
            $place = "$name after {$if->getEndFilePos()}";
            if ($if->getEndLine() < $node->getStartLine() && ! isset($this->corrected[$scope][$place])) {
                $this->corrected[$scope] = ($this->corrected[$scope] ?? []) + [$place => true];
                $before = $scope->getType(new Variable($name, ['startLine' => $if->getStartLine() - 1]));
                if ($type = $this->typeAfter($if, $name, $before, $scope)) {
                    $scope->addVariableType($if->getEndLine(), $name, $type);
                }
            }
        }

        return null;
    }

    /**
     * Only for variables written as a whole or by a named key. What a loop adds (`$list[] = …`) is left
     * to Scramble.
     *
     * @return array<string, list<If_>>
     */
    private function conditionsIn(Node $function): array
    {
        $conditions = [];
        foreach ((new NodeFinder)->findInstanceOf([$function], If_::class) as $if) {
            $written = [];
            foreach ((new NodeFinder)->findInstanceOf([$if], Assign::class) as $assign) {
                for ($target = $assign->var; $target instanceof ArrayDimFetch; $target = $target->var);
                if ($target instanceof Variable && is_string($name = $target->name)) {
                    $written[$name] = ($written[$name] ?? true) && ($assign->var === $target || $this->keyWritten($assign, $name) !== null);
                }
            }
            foreach (array_keys(array_filter($written)) as $name) {
                $conditions[$name][] = $if;
            }
        }
        foreach ($conditions as &$ifs) {
            usort($ifs, fn (If_ $one, If_ $other): int => $one->getEndLine() <=> $other->getEndLine());
        }

        return $conditions;
    }

    /** What the variable can hold after the `if`, or null when no branch goes on. */
    private function typeAfter(If_ $if, string $name, Type $before, Scope $scope): ?Type
    {
        $branches = array_map(fn (Node $branch): array => $branch->stmts, [$if, ...$if->elseifs, ...array_filter([$if->else])]);
        $types = array_map(fn (array $statements): ?Type => $this->typeAfterBranch($statements, $name, $before, $scope), $branches);
        $types = array_values(array_filter($if->else ? $types : [$before, ...$types]));
        $known = array_values(array_filter($types, fn (Type $type): bool => ! $type instanceof UnknownType)) ?: $types;

        return match (true) {
            $known === [] => null,
            $before instanceof KeyedArrayType && array_all($known, fn (Type $type): bool => $type instanceof KeyedArrayType && $this->startsAs($type, $before)) => $this->withOptionalKeys($known),
            default => Union::wrap($known),
        };
    }

    /** @param  Node[]  $statements */
    private function typeAfterBranch(array $statements, string $name, Type $type, Scope $scope): ?Type
    {
        foreach ($statements as $statement) {
            if ($statement instanceof If_) {
                $type = $this->typeAfter($statement, $name, $type, $scope);
            }
            $assign = $statement instanceof Expression && $statement->expr instanceof Assign ? $statement->expr : null;
            if ($assign?->var instanceof Variable && $assign->var->name === $name) {
                $type = $scope->getType($assign->expr);
            } elseif ($type instanceof KeyedArrayType && ($key = $this->keyWritten($assign, $name)) !== null) {
                $type = new KeyedArrayType([...$this->itemsWithout($type, $key), new ArrayItemType_($key, $scope->getType($assign->expr))]);
            }
            if ($type === null || $statement instanceof Return_ || $statement instanceof Expression && $statement->expr instanceof Expr\Throw_) {
                return null;
            }
        }

        return $type;
    }

    /** The key of `$name['key'] = …`. */
    private function keyWritten(?Assign $assign, string $name): ?string
    {
        $target = $assign?->var;

        return $target instanceof ArrayDimFetch && $target->var instanceof Variable && $target->var->name === $name && $target->dim instanceof String_
            ? $target->dim->value
            : null;
    }

    private function startsAs(KeyedArrayType $type, KeyedArrayType $before): bool
    {
        return array_all($before->items, fn (ArrayItemType_ $item): bool => $item->key === null
            ? in_array($item, $type->items, true)
            : array_any($type->items, fn (ArrayItemType_ $other): bool => $other->key === $item->key));
    }

    /**
     * One set of keys for all branches: a key that is not in each of them is optional.
     *
     * @param  non-empty-list<KeyedArrayType>  $types
     */
    private function withOptionalKeys(array $types): KeyedArrayType
    {
        $items = [];
        foreach ($types as $type) {
            foreach ($type->items as $item) {
                $items[$item->key ?? spl_object_id($item).' unpacked'][] = $item;
            }
        }

        return new KeyedArrayType(array_values(array_map(fn (array $same): Type => new ArrayItemType_(
            $same[0]->key,
            Union::wrap(array_map(fn (ArrayItemType_ $item): Type => $item->value, $same)),
            isOptional: count($same) < count($types) || array_any($same, fn (ArrayItemType_ $item): bool => $item->isOptional),
            shouldUnpack: $same[0]->shouldUnpack,
        )->mergeAttributes($same[0]->attributes()), $items)));
    }

    /** @return list<ArrayItemType_> */
    private function itemsWithout(KeyedArrayType $type, string $key): array
    {
        return array_values(array_filter($type->items, fn (ArrayItemType_ $item): bool => $item->key !== $key));
    }
}
