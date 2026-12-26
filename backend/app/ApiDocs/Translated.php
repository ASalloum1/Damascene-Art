<?php

namespace App\ApiDocs;

use PhpParser\Node\Expr;

/**
 * Which exceptions reach the caller as they are. Controller::handleRequestFailure() turns the
 * others into its 500.
 */
final class Translated
{
    public function __construct(
        public readonly bool $httpExceptions = true,
        public readonly bool $missingRecords = true,
    ) {}

    /** @param  list<string>  $given  the parameters that the caller of the wrapper filled in */
    public static function by(Expr\MethodCall $handler, array $given = []): self
    {
        $translates = [];
        foreach ($handler->getArgs() as $argument) {
            $value = $argument->value;
            $translates[$argument->name->name ?? ''] = $value instanceof Expr\ConstFetch
                ? $value->name->toLowerString() === 'true'
                // `$operation !== null`: true when the caller names the operation.
                : $value instanceof Expr\BinaryOp\NotIdentical && $value->left instanceof Expr\Variable && in_array($value->left->name, $given, true);
        }

        return new self($translates['translateHttpExceptions'] ?? false, $translates['translateModelNotFound'] ?? false);
    }

    public function and(self $other): self
    {
        return new self($this->httpExceptions && $other->httpExceptions, $this->missingRecords && $other->missingRecords);
    }
}
