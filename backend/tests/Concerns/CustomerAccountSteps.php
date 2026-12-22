<?php

namespace Tests\Concerns;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\User;
use Closure;
use Illuminate\Hashing\BcryptHasher;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use Symfony\Component\Mime\Email;

/** Steps of the tests about customer accounts and their emails (ADR 0055). */
trait CustomerAccountSteps
{
    /** How often a password was hashed, to store or to compare it: both take the same long time. */
    private function passwordHashesDuring(callable $request): int
    {
        $hashes = 0;
        $this->countPasswordHashes(function () use (&$hashes): void {
            $hashes++;
        });
        $request();

        return $hashes;
    }

    private function countPasswordHashes(Closure $onHash): void
    {
        $counting = new class(['rounds' => 4], $onHash) extends BcryptHasher
        {
            public function __construct(array $options, private readonly Closure $onHash)
            {
                parent::__construct($options);
            }

            public function make($value, array $options = [])
            {
                ($this->onHash)();

                return parent::make($value, $options);
            }

            public function check($value, $hashedValue, array $options = [])
            {
                ($this->onHash)();

                return parent::check($value, $hashedValue, $options);
            }
        };
        Hash::extend('counting', fn (): BcryptHasher => $counting);
        Hash::forgetDrivers();
        config(['hashing.driver' => 'counting']);
    }

    private function account(string $email, array $details = []): User
    {
        $user = User::factory()->make(['email' => $email, 'type' => 'customers', 'password' => 'password123'])->forceFill($details);
        $user->save();
        $user->type === 'admin' ? Admin::query()->create(['user_id' => $user->id]) : Customer::query()->create(['user_id' => $user->id]);

        return $user;
    }

    private function signUp(string $email, array $data = [], string $language = 'ar'): TestResponse
    {
        return $this->postJson('/api/customers/register', [
            'first_name' => 'Huda', 'last_name' => 'Haddad', 'phone' => '0999000243', 'email' => $email,
            'password' => 'password123', 'password_confirmation' => $data['password'] ?? 'password123',
            'address' => 'Damascus', ...$data,
        ], ['Accept-Language' => $language]);
    }

    private function signIn(string $email, string $password = 'password123'): TestResponse
    {
        return $this->postJson('/api/customers/login', ['email' => $email, 'password' => $password]);
    }

    /** @return Collection<int, Email> */
    private function emailsTo(string $address): Collection
    {
        return Mail::mailer()->getSymfonyTransport()->messages()
            ->map(fn ($sent) => $sent->getOriginalMessage())
            ->filter(fn (Email $email): bool => $email->getTo()[0]->getAddress() === $address)
            ->values();
    }
}
