<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\AutoResolvingArgumentTypeBag;
use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\Infer\Services\ReferenceTypeResolver;
use Dedoc\Scramble\Support\Type\FunctionType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\TypeHelper;
use Illuminate\Database\DatabaseManager;

/**
 * What `DB::transaction()` gives back is what its closure returns. When the closure is declared as
 * `: array` and Scramble is not sure that the found shape fits, it would keep only the word «array» (its FunctionLikeAstDefinition::getReturnType()).
 */
class TransactionResult implements MethodReturnTypeExtension
{
    public function shouldHandle(ObjectType $type): bool
    {
        // Scramble reads a call to the DB facade as a call to the class behind it: FacadeStaticMethodReturnTypeExtension.
        return $type->isInstanceOf(DatabaseManager::class);
    }

    public function getMethodReturnType(MethodCallEvent $event): ?Type
    {
        $arguments = $event->arguments instanceof AutoResolvingArgumentTypeBag ? $event->arguments->allUnresolved() : $event->arguments->all();
        $callback = array_values($arguments)[0] ?? null;

        if ($event->name !== 'transaction' || ! $callback instanceof FunctionType) {
            return null;
        }
        $result = ReferenceTypeResolver::getInstance()->resolve($event->scope, $callback->getReturnType());

        // PHP itself refuses a null from a closure that is declared as `: array`.
        return $callback->declaredReturnType && ! TypeHelper::canContainNull($callback->declaredReturnType)
            ? TypeHelper::withoutNull($result)
            : $result;
    }
}
