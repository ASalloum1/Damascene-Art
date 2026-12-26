<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\AutoResolvingArgumentTypeBag;
use Dedoc\Scramble\Infer\Extensions\Event\StaticMethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\StaticMethodReturnTypeExtension;
use Dedoc\Scramble\Infer\Services\ReferenceTypeResolver;
use Dedoc\Scramble\Support\Type\FunctionType;
use Dedoc\Scramble\Support\Type\Type;
use Illuminate\Support\Facades\DB;

/**
 * What `DB::transaction()` gives back is what its closure returns. When the closure is declared as
 * `: array` and Scramble is not sure that the found shape fits, it would keep only the word «array».
 */
class TransactionResult implements StaticMethodReturnTypeExtension
{
    public function shouldHandle(string $name): bool
    {
        return $name === DB::class;
    }

    public function getStaticMethodReturnType(StaticMethodCallEvent $event): ?Type
    {
        $arguments = $event->arguments instanceof AutoResolvingArgumentTypeBag ? $event->arguments->allUnresolved() : $event->arguments->all();
        $callback = array_values($arguments)[0] ?? null;

        return $event->name === 'transaction' && $callback instanceof FunctionType
            ? ReferenceTypeResolver::getInstance()->resolve($event->scope, $callback->getReturnType())
            : null;
    }
}
