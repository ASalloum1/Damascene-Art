<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer;
use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\Infer\Scope\GlobalScope;
use Dedoc\Scramble\Infer\Services\ReferenceTypeResolver;
use Dedoc\Scramble\Support\Type\ArrayType;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Reference\MethodCallReferenceType;
use Dedoc\Scramble\Support\Type\TemplateType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\Union;
use Dedoc\Scramble\Support\Type\UnknownType;
use Dedoc\Scramble\Support\TypeManagers\ResourceCollectionTypeManager;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Http\Resources\Json\ResourceCollection;

/**
 * Our services resolve a resource where they read its record. What comes out is the array that the
 * resource writes, and it remembers the resource, so that NamedShape can give the shape its name.
 */
class ResolvedResource implements MethodReturnTypeExtension
{
    public const NAME = 'resource';

    public function shouldHandle(ObjectType $type): bool
    {
        return $type->isInstanceOf(JsonResource::class);
    }

    public function getMethodReturnType(MethodCallEvent $event): ?Type
    {
        $resource = $event->getInstance();
        if ($event->name !== 'resolve') {
            return null;
        }

        return $resource instanceof Generic && $resource->isInstanceOf(ResourceCollection::class)
            ? new ArrayType(self::shapeOf(ResourceCollectionTypeManager::make($resource)->getCollectedType()))
            : self::shapeOf($resource);
    }

    /** The array that a resource writes. */
    public static function shapeOf(Type $resource): Type
    {
        $resource = $resource instanceof ObjectType ? self::withDeclaredTypes($resource) : $resource;
        $shape = ReferenceTypeResolver::getInstance()->resolve(new GlobalScope, new MethodCallReferenceType($resource, 'toArray', []));
        if ($shape instanceof KeyedArrayType && $resource instanceof ObjectType) {
            $shape = $shape->clone();
            $shape->setAttribute(self::NAME, $resource->name);
        }

        return $shape;
    }

    /**
     * Scramble gives a constructor's property the type of the value passed to it
     * (Dedoc\Scramble\Infer\Services\ReferenceTypeResolver). Where it does not know that value, the type
     * that the constructor declares still holds.
     */
    private static function withDeclaredTypes(ObjectType $resource): Generic
    {
        $given = $resource instanceof Generic ? $resource->templateTypes : [];

        return new Generic($resource->name, array_map(
            fn (TemplateType $property, int $place): Type => self::isKnown($given[$place] ?? new UnknownType)
                ? $given[$place]
                : $property->is ?? new UnknownType,
            $properties = app(Infer::class)->analyzeClass($resource->name)->templateTypes,
            array_keys($properties),
        ));
    }

    private static function isKnown(Type $type): bool
    {
        return ! array_any($type instanceof Union ? $type->types : [$type], fn (Type $choice): bool => $choice instanceof UnknownType);
    }
}
