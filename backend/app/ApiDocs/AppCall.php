<?php

namespace App\ApiDocs;

use PhpParser\Node\Expr;
use PhpParser\Node\Expr\MethodCall;
use PhpParser\Node\Expr\NullsafeMethodCall;
use PhpParser\Node\Expr\StaticCall;

/**
 * A place in this app's code that calls another method of this app.
 */
final class AppCall
{
    public function __construct(
        public readonly MethodCall|NullsafeMethodCall|StaticCall $node,
        public readonly AppMethod $target,
    ) {}

    /** @return array<int|string, Expr> the arguments, by position or by name */
    public function arguments(): array
    {
        $arguments = [];
        foreach ($this->node->isFirstClassCallable() ? [] : $this->node->getArgs() as $position => $argument) {
            $arguments[$argument->name->name ?? $position] = $argument->value;
        }

        return $arguments;
    }
}
