<?php

namespace App\Services\Auth\Google;

use App\Models\User;

/** What Google said about the person who signed in there. */
final readonly class GoogleIdentity
{
    /**
     * @param  string  $id  Google's own number for the account (`sub`): it never changes, the email can
     * @param  bool  $vouchesForEmail  Google itself vouches that the address is this person's today (ADR 0057)
     * @param  ?string  $picture  address of the profile picture at Google
     */
    public function __construct(
        public string $id,
        public string $email,
        public bool $vouchesForEmail,
        public string $firstName,
        public string $lastName,
        public ?string $picture,
    ) {}

    /** @param  array<string, mixed>  $claims  of an ID token that GoogleClient has checked */
    public static function fromClaims(array $claims): self
    {
        $email = User::normalizeEmail($claims['email']);
        // Without control characters, and the marks that turn the direction of the text after them.
        $text = fn (string $claim): string => is_string($claims[$claim] ?? null)
            ? mb_substr(trim(preg_replace('/[\p{Cc}\x{202A}-\x{202E}\x{2066}-\x{2069}]+/u', ' ', $claims[$claim])), 0, 255) : '';

        return new self(
            id: $claims['sub'],
            email: $email,
            // Google's own rule: https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
            vouchesForEmail: str_ends_with($email, '@gmail.com') || $text('hd') !== '',
            firstName: $text('given_name') ?: $text('name') ?: strstr($email, '@', true),
            lastName: $text('given_name') === '' ? '' : $text('family_name'),
            // An address, so never cut.
            picture: is_string($claims['picture'] ?? null) ? $claims['picture'] : null,
        );
    }
}
