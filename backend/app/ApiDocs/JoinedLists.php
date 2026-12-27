<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\ExpressionTypeInferExtension;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\Infer\Scope\Scope;
use Dedoc\Scramble\Support\Type\ArrayItemType_;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\IntegerType;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Reference\CallableCallReferenceType;
use Dedoc\Scramble\Support\Type\Reference\MethodCallReferenceType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\Union;
use Illuminate\Support\Collection;
use PhpParser\Node\Expr;
use PhpParser\Node\Identifier;

/**
 * What our code holds after joining: `$sales->concat($returns)`, `$rows->push([...])` in a loop, and
 * `$receipt + ['replayed' => true]`. Scramble names only the first list, no item, and a number
 * (its ExpressionTypeInferrer takes every `+` for a sum).
 */
class JoinedLists implements ExpressionTypeInferExtension, MethodReturnTypeExtension
{
    public function shouldHandle(ObjectType $type): bool
    {
        return $type instanceof Generic && $type->isInstanceOf(Collection::class);
    }

    public function getMethodReturnType(MethodCallEvent $event): ?Type
    {
        $list = $event->instance;
        $added = $event->name === 'concat' ? $event->getArg('source', 0) : null;
        if (! $list instanceof Generic || ! $added instanceof Generic || ! $added->isInstanceOf(Collection::class)) {
            return null;
        }
        [$key, $item] = $list->templateTypes;

        return new Generic(Collection::class, [$key, Union::wrap([$item, $added->templateTypes[1]])]);
    }

    public function getType(Expr $node, Scope $scope): ?Type
    {
        if ($node instanceof Expr\BinaryOp\Plus && ($node->left instanceof Expr\Array_ || $node->right instanceof Expr\Array_)) {
            // The same as [...$right, ...$left]: a key of the left side wins.
            return new KeyedArrayType(array_map(
                fn (Expr $side): ArrayItemType_ => new ArrayItemType_(null, $scope->getType($side), shouldUnpack: true),
                [$node->right, $node->left],
            ));
        }
        if ($node instanceof Expr\MethodCall && $node->name instanceof Identifier && $node->name->name === 'push'
            && $node->var instanceof Expr\Variable && is_string($node->var->name) && isset($node->args[0])) {
            $list = $scope->getType($node->var);
            $added = new Generic(Collection::class, [new IntegerType, $scope->getType($node->args[0]->value)]);
            $isNew = $list instanceof CallableCallReferenceType; // `collect()`
            $scope->addVariableType($node->getEndLine(), $node->var->name, $isNew ? $added : new MethodCallReferenceType($list, 'concat', [$added]));
        }

        return null;
    }
}
