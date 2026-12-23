<?php

namespace App\Services\Auth;

use App\Models\Customer;
use App\Models\OneTimeLink;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Sign-up never tells who has an account (ADR 0055): the answer is always the same, and every
 * address costs one password hash and one queued email. Only the owner of the address learns more,
 * from that email.
 */
class CustomerRegisterService
{
    public function __construct(private readonly CustomerActivationService $activation) {}

    /** @param  string  $language  of the site the customer was reading, for the email */
    public function register(array $data, string $language): void
    {
        $email = User::normalizeEmail($data['email']);
        $details = [
            'first_name' => $data['first_name'],
            'last_name' => $data['last_name'],
            'phone' => $data['phone'] ?? null,
            'password' => Hash::make($data['password']),
        ];

        $allowed = AccountEmailLimit::allows('sign-up', $email);

        DB::transaction(function () use ($email, $details, $language, $allowed): void {
            $user = User::whoseEmailIs($email)->lockForUpdate()->first()
                ?? $this->create($email, $details)
                // Another sign-up stored the address first. This one is now the later of the two.
                ?? User::whoseEmailIs($email)->lockForUpdate()->firstOrFail();

            if (! $user->wasRecentlyCreated && $user->isWaitingForActivation()) {
                // A Google account linked before is as unproven as the earlier password, and can be a stranger's (ADR 0057).
                // An address is left from when sign-up asked for one, and belongs to the old details too.
                $user->forceFill([...$details, 'address' => null, 'google_id' => null])->save();
                // Also past the limit, when no new link follows: the old one belongs to the old details.
                OneTimeLink::revokeUnused($user, OneTimeLink::ACTIVATION);
            }
            $this->activation->emailTo($email, $allowed ? $user : null, $language);
        });
    }

    /** @return User|null null when the address was taken meanwhile */
    private function create(string $email, array $details): ?User
    {
        try {
            return DB::transaction(function () use ($email, $details): User {
                $user = (new User)->forceFill([...$details, 'email' => $email, 'type' => 'customers', 'activated_at' => null]);
                $user->save();
                Customer::query()->create(['user_id' => $user->id]);

                return $user;
            });
        } catch (UniqueConstraintViolationException) {
            return null;
        }
    }
}
