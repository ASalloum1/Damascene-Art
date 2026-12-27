<?php

namespace Tests;

use App\Models\User;
use Closure;
use Illuminate\Broadcasting\Broadcasters\NullBroadcaster;
use Illuminate\Broadcasting\BroadcastEvent;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Http\Client\Events\RequestSending;
use Illuminate\Queue\Events\JobExceptionOccurred;
use Illuminate\Queue\Events\JobProcessed;
use Illuminate\Queue\Events\JobProcessing;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;

abstract class TestCase extends BaseTestCase
{
    private int $portalDevice = 0;

    /** @var list<string> each call to another server that was made with a transaction open */
    private array $callsInsideTransactions = [];

    protected function setUp(): void
    {
        parent::setUp();
        // Sent emails are marked in the file cache, which would otherwise write into the checkout.
        config(['cache.stores.file' => ['driver' => 'array']]);
        $this->noticeCallsInsideTransactions();
    }

    /** Another server can take half a minute to answer, and an open transaction holds everybody else that long (ADR 0054). */
    protected function assertPostConditions(): void
    {
        parent::assertPostConditions();
        $this->assertSame([], $this->callsInsideTransactions, 'These wait for another server with a transaction open. Queue them, or use DB::afterCommit.');
    }

    private function noticeCallsInsideTransactions(): void
    {
        $outside = [DB::transactionLevel()];
        $notice = function (string $call) use (&$outside): void {
            if (DB::transactionLevel() > end($outside)) {
                $this->callsInsideTransactions[] = request()->method().' '.request()->path().': '.$call;
            }
        };
        Event::listen(RequestSending::class, fn (RequestSending $sending) => $notice($sending->request->url()));
        Broadcast::extend('noticed', fn () => new class($notice) extends NullBroadcaster
        {
            public function __construct(private readonly Closure $notice) {}

            public function broadcast(array $channels, $event, array $payload = []): void
            {
                ($this->notice)('live notice '.$event);
            }
        });
        config(['broadcasting.default' => 'noticed', 'broadcasting.connections.noticed' => ['driver' => 'noticed']]);
        // The tests run a job where it is queued. In the shop the worker runs it, after the commit and with nothing open.
        $isAJob = fn (JobProcessing|JobProcessed|JobExceptionOccurred $event): bool => $event->job->resolveName() !== BroadcastEvent::class;
        Event::listen(JobProcessing::class, function (JobProcessing $event) use (&$outside, $isAJob): void {
            if ($isAJob($event)) {
                $outside[] = DB::transactionLevel();
            }
        });
        Event::listen([JobProcessed::class, JobExceptionOccurred::class], function (JobProcessed|JobExceptionOccurred $event) use (&$outside, $isAJob): void {
            if ($isAJob($event)) {
                array_pop($outside);
            }
        });
    }

    protected function bootstrapCustomerCsrf(): void
    {
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $response = $this->get('/sanctum/customers/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie('damascene_customer_session', $response->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $response->getCookie('XSRF-CUSTOMER', false)->getValue());
    }

    protected function signInPortal(User $user, string $password = 'password123'): static
    {
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('Authorization')->withoutHeader('X-XSRF-TOKEN');
        $this->withServerVariables(['REMOTE_ADDR' => '192.0.2.'.(++$this->portalDevice)]);
        auth()->forgetGuards();
        $scope = $user->type === 'customers' ? 'customers' : 'staff';
        $cookie = $scope === 'customers' ? 'damascene_customer_session' : 'damascene_staff_session';
        $csrf = $scope === 'customers' ? 'XSRF-CUSTOMER' : 'XSRF-STAFF';
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/'.$scope.'/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie($cookie, $bootstrap->getCookie($cookie, false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie($csrf, false)->getValue());
        $login = $this->postJson('/api/'.$scope.'/login', ['email' => $user->email, 'password' => $password])->assertOk();
        $this->withUnencryptedCookie($cookie, $login->getCookie($cookie, false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $login->getCookie($csrf, false)->getValue());

        return $this;
    }
}
