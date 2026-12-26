<?php

namespace App\ApiDocs;

use Illuminate\Http\Request;
use PhpParser\Node\Stmt\ClassMethod;
use ReflectionClass;
use Throwable;

/**
 * One method of this app, as an object of `$class` runs it.
 */
final class AppMethod
{
    private ?object $instance = null;

    public function __construct(
        public readonly string $class,
        /** Where it is declared: `self::` and private members are read from there. */
        public readonly string $declaredIn,
        public readonly string $name,
        public readonly ClassMethod $node,
    ) {}

    public function id(): string
    {
        return "$this->class::$this->name";
    }

    /** The name of the parameter that an argument, given by position or by name, goes to. */
    public function parameterName(int|string $argument): string
    {
        return is_string($argument) ? $argument : ($this->node->params[$argument] ?? end($this->node->params))->var->name;
    }

    /** An object to read the class's own constants, properties and helpers from; null for a trait or an abstract class. */
    public function instance(): ?object
    {
        if ($this->instance || ! (new ReflectionClass($this->class))->isInstantiable()) {
            return $this->instance;
        }
        if (is_a($this->class, Request::class, true)) {
            return $this->instance = new $this->class; // the container would check it, as a real one
        }
        try {
            return $this->instance = app($this->class);
        } catch (Throwable) {
            return $this->instance = (new ReflectionClass($this->class))->newInstanceWithoutConstructor();
        }
    }
}
