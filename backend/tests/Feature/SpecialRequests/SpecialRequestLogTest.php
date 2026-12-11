<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\SpecialOrder;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #263: the admin's log of custom orders and wholesale requests, by week (Saturday to
 * Friday) or calendar month in the site's time zone (Asia/Damascus, UTC+3). Money counts
 * by the date it was collected; accepted, rejected and closed counts by the decision date.
 * Times below are UTC, as stored; the comments give the Damascus wall clock.
 */
class SpecialRequestLogTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $admin;

    private ?int $customerId = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->createAdmin();
        $this->signInPortal($this->admin);
    }

    /** An accepted request, decided at `$decidedAt` and, when given, collected at `$collectedAt`. */
    private function accepted(string $decidedAt, ?string $collectedAt = null, float $price = 400, ?float $amount = null): SpecialOrder
    {
        return $this->request($collectedAt ? 'completed' : 'processing', [
            'agreed_price' => $price,
            'decided_at' => $decidedAt,
            'decided_by' => $this->admin->id,
            'collected_amount' => $collectedAt ? ($amount ?? $price) : null,
            'collected_at' => $collectedAt,
            'collected_by' => $collectedAt ? $this->admin->id : null,
        ]);
    }

    private function ended(string $status, string $decidedAt, ?string $reason = null): SpecialOrder
    {
        return $this->request($status, ['decided_at' => $decidedAt, 'decided_by' => $this->admin->id, 'decision_reason' => $reason]);
    }

    private function request(string $status, array $fields = []): SpecialOrder
    {
        $this->customerId ??= $this->createCustomer('log-customer@example.com')[1]->id;

        return SpecialOrder::query()->create($fields + [
            'customer_id' => $this->customerId,
            'pudget' => 300,
            'description' => 'Inlaid box',
            'status' => $status,
            'is_read' => true,
        ]);
    }

    private function log(?string $period = null)
    {
        return $this->getJson('/api/admin/special-requests/log'.($period ? "?period={$period}" : ''));
    }

    /** @return array<int, string> "event:id" for each row, in the order the log lists them. */
    private function rows($response): array
    {
        return array_map(fn (array $row): string => "{$row['event']}:{$row['request']['id']}", $response->json('data.rows'));
    }

    public function test_the_log_opens_on_the_current_month_in_damascus_time(): void
    {
        // 30 Nov 22:00 UTC is already 1 December, 01:00, in Damascus.
        $this->travelTo('2026-11-30 22:00:00');
        $december = $this->accepted('2026-11-30 21:30:00', '2026-11-30 21:30:00', 500);  // 1 Dec, 00:30
        $november = $this->accepted('2026-11-30 20:30:00', '2026-11-30 20:30:00', 300);  // 30 Nov, 23:30

        $response = $this->log()->assertOk()
            ->assertJsonPath('data.period.unit', 'month')
            ->assertJsonPath('data.period.key', '2026-12')
            ->assertJsonPath('data.period.start', '2026-12-01T00:00:00+03:00')
            ->assertJsonPath('data.period.end', '2027-01-01T00:00:00+03:00')
            ->assertJsonPath('data.period.current', true)
            ->assertJsonPath('data.period.previous', '2026-11')
            ->assertJsonPath('data.period.next', null)
            ->assertJsonPath('data.timezone', 'Asia/Damascus')
            ->assertJsonPath('data.totals.collected', 500)
            ->assertJsonPath('data.totals.accepted', 1);
        $this->assertSame(["collected:{$december->id}", "decided:{$december->id}"], $this->rows($response));

        $response = $this->log('2026-11')->assertOk()
            ->assertJsonPath('data.period.current', false)
            ->assertJsonPath('data.period.next', '2026-12')
            ->assertJsonPath('data.totals.collected', 300);
        $this->assertSame(["collected:{$november->id}", "decided:{$november->id}"], $this->rows($response));
    }
}
