<?php

namespace App\ApiDocs;

use PhpParser\Node\Expr;

/**
 * A method on the way from a route's action, with the call that led to it.
 */
final class Step
{
    public function __construct(
        public readonly AppMethod $method,
        public readonly Translated $translated = new Translated,
        private readonly ?AppCall $call = null,
        private readonly ?Step $caller = null,
    ) {}

    /**
     * What the caller gave for a parameter of the method, with the step to read it in.
     *
     * @return array{Expr, Step}|null
     */
    public function given(string $parameter): ?array
    {
        foreach ($this->call?->arguments() ?? [] as $argument => $expression) {
            if ($this->method->parameterName($argument) === $parameter) {
                return [$expression, $this->caller];
            }
        }

        return null;
    }

    /** The same for two steps that lead to the same refusals. */
    public function id(bool $callMatters): string
    {
        return implode(' ', [
            $this->method->id(), (int) $this->translated->httpExceptions, (int) $this->translated->missingRecords,
            $callMatters && $this->call ? spl_object_id($this->call->node) : '',
        ]);
    }
}
