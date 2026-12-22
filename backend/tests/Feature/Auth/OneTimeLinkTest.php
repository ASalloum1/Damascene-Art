<?php

namespace Tests\Feature\Auth;

use App\Models\OneTimeLink;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * A link proves its address once (ADR 0055). Each case holds a copy of the link from before the
 * change, as a request running at the same moment does.
 */
class OneTimeLinkTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->user = User::factory()->create(['email' => 'huda@example.com']);
    }

    public function test_a_link_can_be_used_once(): void
    {
        $token = $this->issue();
        $first = $this->find($token);
        $second = $this->find($token);

        $this->assertTrue($first->use());
        $this->assertFalse($second->use());
        $this->assertFalse($this->find($token)->isUsable());
    }

    public function test_a_replaced_link_cannot_be_used(): void
    {
        $replaced = $this->find($this->issue());
        $token = $this->issue();

        $this->assertFalse($replaced->use());
        $this->assertTrue($this->find($token)->use());
    }

    public function test_an_expired_link_cannot_be_used(): void
    {
        $token = $this->issue();
        $link = $this->find($token);
        $this->travel(24)->hours();

        $this->assertFalse($link->use());
        $this->assertFalse($this->find($token)->isUsable());
    }

    private function issue(): string
    {
        return OneTimeLink::issue($this->user, OneTimeLink::ACTIVATION, 'huda@example.com');
    }

    private function find(string $token): OneTimeLink
    {
        return OneTimeLink::findByToken(OneTimeLink::ACTIVATION, $token);
    }
}
