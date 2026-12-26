<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\Extensions\ExpressionTypeInferExtension;
use Dedoc\Scramble\Infer\Scope\Scope;
use Dedoc\Scramble\Support\Type\ArrayItemType_;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\TypeHelper;
use PhpParser\Node\ArrayItem;
use PhpParser\Node\Expr;
use PhpParser\Node\Expr\Array_;
use PhpParser\Node\Expr\Ternary;

/**
 * `[..., ...($condition ? ['key' => …] : [])]` has an optional key. Scramble would call the whole set
 * unknown, because it unpacks only one known set of keys (its TypeHelper::unpackIfArray()).
 */
class OptionalKeys implements ExpressionTypeInferExtension
{
    public function getType(Expr $node, Scope $scope): ?Type
    {
        if (! $node instanceof Array_ || ! array_any($node->items, fn (ArrayItem $item): bool => $this->optionalSet($item) !== null)) {
            return null;
        }
        $items = [];
        foreach ($node->items as $item) {
            $set = $this->optionalSet($item);
            array_push($items, ...$set ? array_map(function (ArrayItem $item) use ($scope): ArrayItemType_ {
                $type = clone $scope->getType($item);
                $type->isOptional = true;

                return $type;
            }, $set->items) : [$scope->getType($item)]);
        }

        return TypeHelper::unpackIfArray(new KeyedArrayType($items));
    }

    /** The set in `...($condition ? ['key' => …] : [])`, when it has only named keys. */
    private function optionalSet(ArrayItem $item): ?Array_
    {
        $choice = $item->unpack ? $item->value : null;
        if (! $choice instanceof Ternary || ! $choice->if instanceof Array_ || ! $choice->else instanceof Array_) {
            return null;
        }
        [$set, $nothing] = $choice->if->items === [] ? [$choice->else, $choice->if] : [$choice->if, $choice->else];

        return $nothing->items === [] && array_all($set->items, fn (ArrayItem $item): bool => $item->key !== null && ! $item->unpack) ? $set : null;
    }
}
