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

    public static function by(Expr\MethodCall $handler): self
    {
        $translates = [];
        foreach ($handler->getArgs() as $argument) {
            $translates[$argument->name->name ?? ''] = $argument->value instanceof Expr\ConstFetch && $argument->value->name->toLowerString() === 'true';
        }

        return new self($translates['translateHttpExceptions'] ?? false, $translates['translateModelNotFound'] ?? false);
    }

    public function and(self $other): self
    {
        return new self($this->httpExceptions && $other->httpExceptions, $this->missingRecords && $other->missingRecords);
    }
}
