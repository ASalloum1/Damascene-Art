<?php

namespace App\ApiDocs;

use App\Http\Controllers\Controller;
use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\ExpressionTypeInferExtension;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\Infer\Scope\Scope;
use Dedoc\Scramble\Infer\Services\ReferenceTypeResolver;
use Dedoc\Scramble\Support\Type\ArrayItemType_;
use Dedoc\Scramble\Support\Type\ArrayType;
use Dedoc\Scramble\Support\Type\FunctionType;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\Literal\LiteralIntegerType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Reference\CallableCallReferenceType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\Union;
use Illuminate\Http\JsonResponse;
use PhpParser\Node\Expr;
use PhpParser\Node\Identifier;
use ReflectionMethod;

/**
 * Our controllers hand their work to `handleRequestFailure()`, `respond()` or `answer()` as a closure. This tells
 * Scramble that the answer is what the closure gives, and makes `$isNew ? 201 : 200` two answers.
 */
class WrappedAnswerType implements ExpressionTypeInferExtension, MethodReturnTypeExtension
{
    /** The same `$isNew ? 201 : 200` in an answer that no closure wraps. */
    public function getType(Expr $node, Scope $scope): ?Type
    {
        $status = $node instanceof Expr\MethodCall && $node->name instanceof Identifier && $node->name->name === 'json' ? $node->args[1]->value ?? null : null;

        return $status instanceof Expr\Ternary && $status->if ? $this->oneForEachStatus(new Generic(JsonResponse::class, [
            $scope->getType($node->args[0]->value),
            Union::wrap([$scope->getType($status->if), $scope->getType($status->else)]),
            new ArrayType,
        ])) : null;
    }

    public function shouldHandle(ObjectType $type): bool
    {
        return is_a($type->name, Controller::class, true);
    }

    public function getMethodReturnType(MethodCallEvent $event): ?Type
    {
        $callback = match ($event->name) {
            'respond', 'handleRequestFailure' => $this->argument($event, 'callback'),
            'answer' => $this->argument($event, 'step'), // GoogleSignInController
            default => null,
        };
        if (! $callback instanceof FunctionType) {
            return null;
        }
        $answer = ReferenceTypeResolver::getInstance()->resolve($event->scope, new CallableCallReferenceType($callback, []));
        if ($event->name === 'respond') {
            $answer = new Generic(JsonResponse::class, [
                new KeyedArrayType([
                    new ArrayItemType_('message', $this->argument($event, 'message')),
                    new ArrayItemType_('data', $answer),
                ]),
                $this->argument($event, 'status', new LiteralIntegerType(200)),
                new ArrayType,
            ]);
        }

        return $this->oneForEachStatus($answer);
    }

    private function argument(MethodCallEvent $event, string $name, ?Type $default = null): ?Type
    {
        foreach ((new ReflectionMethod($event->instance->name, $event->name))->getParameters() as $parameter) {
            if ($parameter->name === $name) {
                return $event->arguments->get($name, $parameter->getPosition(), $default);
            }
        }

        return $default;
    }

    /** Scramble drops the shape of an answer whose status is not one number (its ResponseTypeToSchema). */
    private function oneForEachStatus(Type $answer): Type
    {
        if ($answer instanceof Union) {
            return Union::wrap(array_map($this->oneForEachStatus(...), $answer->types));
        }
        if (! $answer instanceof Generic || ! $answer->isInstanceOf(JsonResponse::class) || ! $answer->templateTypes[1] instanceof Union) {
            return $answer;
        }

        return Union::wrap(array_map(
            fn (Type $status): Generic => new Generic($answer->name, [$answer->templateTypes[0], $status, $answer->templateTypes[2] ?? new ArrayType]),
            $answer->templateTypes[1]->types,
        ));
    }
}
