<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Extensions\TypeToSchemaExtension;
use Dedoc\Scramble\Support\Generator\ClassBasedReference;
use Dedoc\Scramble\Support\Generator\Types\Type as Schema;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\Type;

/** Describes the shape of a resource once, and every answer that holds it points there. */
class NamedShape extends TypeToSchemaExtension
{
    public function shouldHandle(Type $type): bool
    {
        return $type instanceof KeyedArrayType && $type->hasAttribute(ResolvedResource::NAME);
    }

    /** @param KeyedArrayType $type */
    public function toSchema(Type $type): Schema
    {
        return $this->openApiTransformer->getOrCreateSchemaReference(
            ClassBasedReference::create('schemas', $type->getAttribute(ResolvedResource::NAME), $this->components),
            fn (): Schema => $this->openApiTransformer->transform(new KeyedArrayType($type->items)),
        );
    }
}
