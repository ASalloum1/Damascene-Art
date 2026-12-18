<?php

namespace App\Services\shared;

/**
 * The chatbot service's answer for an Arabic name: an English name, or an answer that is
 * not one (recorded so the same name is not sent again). A failure to ask is no answer.
 */
final readonly class NameTranslation
{
    private function __construct(
        public ?string $english,
    ) {}

    public static function name(string $english): self
    {
        return new self($english);
    }

    public static function unusable(): self
    {
        return new self(null);
    }

    public function isUnusable(): bool
    {
        return $this->english === null;
    }
}
