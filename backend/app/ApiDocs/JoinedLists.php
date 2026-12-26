<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\Union;
use Illuminate\Support\Collection;

/**
 * `$sales->concat($returns)` holds both kinds of items. Laravel's own type for it names only the first.
 */
class JoinedLists implements MethodReturnTypeExtension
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
}
