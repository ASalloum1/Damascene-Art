<?php

namespace Tests\Feature\Auth;

use App\Auth\PortalSessionManager;
use Illuminate\Auth\SessionGuard;
use Tests\TestCase;

class PortalGuardTest extends TestCase
{
    public function test_each_portal_guard_uses_its_own_session_store(): void
    {
        $sessions = app(PortalSessionManager::class);
        $customer = auth()->guard('customer');
        $staff = auth()->guard('staff');

        $this->assertInstanceOf(SessionGuard::class, $customer);
        $this->assertInstanceOf(SessionGuard::class, $staff);
        $this->assertSame($sessions->store('customer'), $customer->getSession());
        $this->assertSame($sessions->store('staff'), $staff->getSession());
        $this->assertNotSame($customer->getSession(), $staff->getSession());
        $this->assertNotSame($customer->getSession()->getHandler(), $staff->getSession()->getHandler());
    }
}
