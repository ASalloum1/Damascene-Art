<?php

namespace App\Services\Auth\Google;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/** Which account of the site belongs to a Google account (ADR 0057). */
class GoogleAccounts
{
    /** By Google's own number for the person, so a changed email still opens the same account. */
    public function linkedTo(GoogleIdentity $google): ?User
    {
        return User::query()->where('google_id', $google->id)->lockForUpdate()->first();
    }

    /**
     * An open account for a new customer: Google has proven the email, so nobody has to (ADR 0055).
     *
     * @return User|null null when the address or the Google account was taken meanwhile
     */
    public function create(GoogleIdentity $google): ?User
    {
        try {
            return DB::transaction(function () use ($google): User {
                $user = (new User)->forceFill([
                    'first_name' => $google->firstName,
                    'last_name' => $google->lastName,
                    'email' => $google->email,
                    'google_id' => $google->id,
                    'type' => 'customers',
                ]);
                $user->save();
                Customer::query()->create(['user_id' => $user->id]);

                // With the columns that the database fills, such as session_version.
                return $user->refresh();
            });
        } catch (UniqueConstraintViolationException) {
            return null;
        }
    }
}
