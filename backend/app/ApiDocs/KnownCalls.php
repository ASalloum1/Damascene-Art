<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\Extensions\AnyMethodReturnTypeExtension;
use Dedoc\Scramble\Infer\Extensions\Event\AnyMethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\Event\FunctionCallEvent;
use Dedoc\Scramble\Infer\Extensions\FunctionReturnTypeExtension;
use Dedoc\Scramble\Support\Type\GenericClassStringType;
use Dedoc\Scramble\Support\Type\IntegerType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\StringType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\UnknownType;

/**
 * Calls that say themselves what they give back, also where Scramble lost what they are called on: the
 * text of a date, a count, and a service that `app()` makes.
 */
class KnownCalls implements AnyMethodReturnTypeExtension, FunctionReturnTypeExtension
{
    public function getMethodReturnType(AnyMethodCallEvent $event): ?Type
    {
        return match (true) {
            ! $event->getInstance() instanceof UnknownType => null,
            in_array($event->getName(), ['toIso8601String', 'toISOString', 'toDateString'], true) => new StringType,
            $event->getName() === 'count' => new IntegerType,
            default => null,
        };
    }

    public function shouldHandle(string $name): bool
    {
        return $name === 'app';
    }

    public function getFunctionReturnType(FunctionCallEvent $event): ?Type
    {
        $class = $event->getArg('abstract', 0);

        return $class instanceof GenericClassStringType && $class->type instanceof ObjectType ? $class->type : null;
    }
}
