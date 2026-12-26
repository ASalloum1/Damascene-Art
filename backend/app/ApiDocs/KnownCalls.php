<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\Extensions\AnyMethodReturnTypeExtension;
use Dedoc\Scramble\Infer\Extensions\Event\AnyMethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\Event\FunctionCallEvent;
use Dedoc\Scramble\Infer\Extensions\FunctionReturnTypeExtension;
use Dedoc\Scramble\Support\Type\FloatType;
use Dedoc\Scramble\Support\Type\FunctionType;
use Dedoc\Scramble\Support\Type\GenericClassStringType;
use Dedoc\Scramble\Support\Type\IntegerType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\StringType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\UnknownType;

/**
 * Calls that say themselves what they give back, also where Scramble lost what they are called on: the
 * text of a date, a count, a sum, the larger of two numbers, and a service that `app()` makes.
 */
class KnownCalls implements AnyMethodReturnTypeExtension, FunctionReturnTypeExtension
{
    public function getMethodReturnType(AnyMethodCallEvent $event): ?Type
    {
        if ($event->getName() === 'sum') {
            $eachValue = $event->getArg('callback', 0);

            return $eachValue instanceof FunctionType ? self::numberOf([$eachValue->getReturnType()]) : null;
        }

        return match (true) {
            ! $event->getInstance() instanceof UnknownType => null,
            in_array($event->getName(), ['toIso8601String', 'toISOString', 'toDateString'], true) => new StringType,
            $event->getName() === 'count' => new IntegerType,
            default => null,
        };
    }

    public function shouldHandle(string $name): bool
    {
        return in_array($name, ['app', 'max', 'min'], true);
    }

    public function getFunctionReturnType(FunctionCallEvent $event): ?Type
    {
        if ($event->getName() !== 'app') {
            return self::numberOf([$event->getArg('value', 0), $event->getArg('values', 1)]);
        }
        $class = $event->getArg('abstract', 0);

        return $class instanceof GenericClassStringType && $class->type instanceof ObjectType ? $class->type : null;
    }

    /**
     * What a sum, or the larger of some numbers, is: whole numbers give a whole number.
     *
     * @param  list<Type>  $types
     */
    private static function numberOf(array $types): ?Type
    {
        return match (true) {
            array_all($types, fn (Type $type): bool => $type instanceof IntegerType) => new IntegerType,
            array_all($types, fn (Type $type): bool => $type instanceof IntegerType || $type instanceof FloatType) => new FloatType,
            default => null,
        };
    }
}
