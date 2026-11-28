<?php

namespace Tests;

use App\Models\User;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function authenticateWithToken(User $user): static
    {
        auth()->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
