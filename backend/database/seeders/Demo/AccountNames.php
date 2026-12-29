<?php

namespace Database\Seeders\Demo;

use JsonException;

/**
 * The names that some accounts of the demo shop have in place of the invented ones of database/demo, for the
 * film (#410). They can be those of real people, and this repository is public: so they stand in a private file
 * outside it, and an error names the file and the account and never a person.
 */
final readonly class AccountNames
{
    /** @param array<string, array{string, string}> $names the first and the last name by the email of the account */
    private function __construct(private array $names) {}

    /**
     * @param  string  $path  the private file, or nothing when every name stays as it is written
     * @param  list<string>  $accounts  the emails of the shop
     */
    public static function read(string $path, array $accounts): self
    {
        if ($path === '') {
            return new self([]);
        }
        $text = is_file($path) && is_readable($path) ? file_get_contents($path) : false;
        if ($text === false) {
            throw new CannotBuild("The names file {$path} (DEMO_NAMES_PATH) is missing or cannot be read.");
        }
        try {
            $people = json_decode($text, true, flags: JSON_THROW_ON_ERROR)['people'] ?? null;
        } catch (JsonException) {
            $people = null;
        }
        if (! is_array($people) || ! array_is_list($people) || $people === []) {
            throw new CannotBuild("The names file {$path} is not a JSON object with a list of `people`.");
        }
        $names = [];
        foreach ($people as $number => $person) {
            $email = is_string($person['email'] ?? null) ? $person['email'] : '';
            if (! in_array($email, $accounts, true)) {
                // Only a numbered demo address is safe to repeat. A misplaced name stays private.
                $account = preg_match('/^customer[0-9]+@example\.com\z/', $email) ? $email : 'number '.($number + 1).' of its people';
                throw new CannotBuild("The names file {$path} names an account that the demo shop does not have: {$account}.");
            }
            $name = array_map(fn (string $part): string => is_string($person[$part] ?? null) ? trim($person[$part]) : '', ['first_name', 'last_name']);
            if (in_array('', $name, true)) {
                throw new CannotBuild("The names file {$path} lacks the first_name or the last_name of {$email}.");
            }
            $names[$email] = $name;
        }

        return new self($names);
    }

    /** @return array{string, string} the first and the last name of the account */
    public function of(string $email, string $firstName, string $lastName): array
    {
        return $this->names[$email] ?? [$firstName, $lastName];
    }
}
