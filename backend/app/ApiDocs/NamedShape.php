<?php

namespace App\ApiDocs;

use App\Http\Resources\ApiResource;
use Dedoc\Scramble\Extensions\TypeToSchemaExtension;
use Dedoc\Scramble\Support\Generator\ClassBasedReference;
use Dedoc\Scramble\Support\Generator\Types\Type as Schema;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Type;

/**
 * Describes the shape of a resource once, and every answer that holds it points there: an array that
 * a resource wrote, and a resource that a comment names.
 */
class NamedShape extends TypeToSchemaExtension
{
    public function shouldHandle(Type $type): bool
    {
        return $type instanceof KeyedArrayType && $type->hasAttribute(ResolvedResource::NAME) || $type->isInstanceOf(ApiResource::class);
    }

    /** @param KeyedArrayType|ObjectType $type */
    public function toSchema(Type $type): Schema
    {
        $resource = $type instanceof ObjectType ? $type->name : $type->getAttribute(ResolvedResource::NAME);

        return $this->openApiTransformer->getOrCreateSchemaReference(
            ClassBasedReference::create('schemas', $resource, $this->components),
            function () use ($type): Schema {
                $shape = $type instanceof ObjectType ? ResolvedResource::shapeOf($type) : $type;

                return $this->openApiTransformer->transform($shape instanceof KeyedArrayType ? new KeyedArrayType($shape->items) : $shape);
            },
        );
    }
}
