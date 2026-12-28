<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Infer\Extensions\Event\PropertyFetchEvent;
use Dedoc\Scramble\Infer\Extensions\PropertyTypeExtension;
use Dedoc\Scramble\Support\Type\FloatType;
use Dedoc\Scramble\Support\Type\NullType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\Union;
use Illuminate\Database\Eloquent\Model;

/**
 * SQLite only: it calls a decimal column «numeric» (Laravel's SQLiteGrammar::typeDecimal()) and answers with a
 * number. Scramble's ModelExtension does not know the name and would write a text.
 */
class NumericColumns implements PropertyTypeExtension
{
    /** @var array<class-string, array<string, bool>> whether each numeric column can be empty, by model */
    private static array $columns = [];

    public function shouldHandle(ObjectType $type): bool
    {
        return $type->isInstanceOf(Model::class);
    }

    public function getPropertyType(PropertyFetchEvent $event): ?Type
    {
        $canBeEmpty = (self::$columns[$event->getInstance()->name] ??= $this->numericColumns($event->getInstance()->name))[$event->getName()] ?? null;

        return match ($canBeEmpty) {
            null => null,
            true => new Union([new FloatType, new NullType]),
            false => new FloatType,
        };
    }

    /**
     * @param  class-string  $class
     * @return array<string, bool>
     */
    private function numericColumns(string $class): array
    {
        if (! is_subclass_of($class, Model::class) || (new \ReflectionClass($class))->isAbstract()) {
            return [];
        }
        $model = new $class;
        $columns = array_filter(
            $model->getConnection()->getSchemaBuilder()->getColumns($model->getTable()),
            fn (array $column): bool => $column['type_name'] === 'numeric' && ! $model->hasCast($column['name']),
        );

        return array_column($columns, 'nullable', 'name');
    }
}
