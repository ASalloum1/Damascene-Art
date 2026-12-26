<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Extensions\TypeToSchemaExtension;
use Dedoc\Scramble\Support\Generator\Types\MixedType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\UnknownType;

/**
 * Scramble writes a part it could not work out as a text (its UnknownType is a StringType). The page says nothing about its type instead.
 */
class UnknownAnswerPart extends TypeToSchemaExtension
{
    public function shouldHandle(Type $type): bool
    {
        return $type instanceof UnknownType;
    }

    public function toSchema(Type $type): MixedType
    {
        return new MixedType;
    }
}
