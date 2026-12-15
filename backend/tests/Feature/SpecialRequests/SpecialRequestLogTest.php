<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\Conversation;
use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreManager;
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

    /** Sets the clock, then signs in again: a session from the real "now" may not reach it. */
    private function at(string $utc): void
    {
        $this->travelTo($utc);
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

    /** Accepted at `$decidedAt`, then cancelled at `$cancelledAt` before delivery. */
    private function cancelled(string $decidedAt, string $cancelledAt, float $price = 400): SpecialOrder
    {
        return $this->request('cancelled', [
            'agreed_price' => $price,
            'decided_at' => $decidedAt,
            'decided_by' => $this->admin->id,
            'cancelled_at' => $cancelledAt,
            'cancelled_by' => $this->admin->id,
            'cancellation_reason' => 'The customer moved abroad',
        ]);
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
        $this->at('2026-11-30 22:00:00');
        $december = $this->accepted('2026-11-30 21:30:00', '2026-11-30 21:30:00', 500);  // 1 Dec, 00:30
        $november = $this->accepted('2026-11-30 20:30:00', '2026-11-30 20:30:00', 300);  // 30 Nov, 23:30

        $response = $this->log()->assertOk()
            ->assertJsonPath('data.period.unit', 'month')
            ->assertJsonPath('data.period.key', '2026-12')
            ->assertJsonPath('data.period.switch_key', 'w2026-11-28')
            ->assertJsonPath('data.rows.0.business_date', '2026-12-01')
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

    public function test_a_week_runs_saturday_to_friday_in_damascus_time(): void
    {
        $this->at('2026-12-10 10:00:00');  // Thursday
        $friday = $this->accepted('2026-12-04 20:30:00');    // Friday 4 Dec, 23:30
        $saturday = $this->accepted('2026-12-04 21:30:00');  // Saturday 5 Dec, 00:30

        $response = $this->log('w2026-12-05')->assertOk()
            ->assertJsonPath('data.period.unit', 'week')
            ->assertJsonPath('data.period.start', '2026-12-05T00:00:00+03:00')
            ->assertJsonPath('data.period.end', '2026-12-12T00:00:00+03:00')
            ->assertJsonPath('data.period.current', true)
            ->assertJsonPath('data.period.previous', 'w2026-11-28')
            ->assertJsonPath('data.period.next', null)
            ->assertJsonPath('data.totals.accepted', 1);
        $this->assertSame(["decided:{$saturday->id}"], $this->rows($response));

        $response = $this->log('w2026-11-28')->assertOk()
            ->assertJsonPath('data.period.end', '2026-12-05T00:00:00+03:00')
            ->assertJsonPath('data.period.switch_key', '2026-12')
            ->assertJsonPath('data.period.next', 'w2026-12-05')
            ->assertJsonPath('data.totals.accepted', 1);
        $this->assertSame(["decided:{$friday->id}"], $this->rows($response));
    }

    /** Owner, 12 Dec 2026 (57): a request shows in every period where something happened to it. */
    public function test_money_counts_in_the_collection_month_and_the_decision_in_the_decision_month(): void
    {
        $this->at('2026-12-20 10:00:00');
        $fromNovember = $this->accepted('2026-11-10 09:00:00', '2026-12-03 09:00:00', 400, 380);
        $sameMonth = $this->accepted('2026-12-01 09:00:00', '2026-12-08 09:00:00', 250);
        $notYet = $this->accepted('2026-12-02 09:00:00', null, 600);

        $response = $this->log('2026-12')->assertOk()
            ->assertJsonPath('data.totals.collected', 630)
            ->assertJsonPath('data.totals.accepted', 2)
            ->assertJsonPath('data.totals.agreed', 850);
        $this->assertSame([
            "collected:{$sameMonth->id}", "collected:{$fromNovember->id}", "decided:{$notYet->id}", "decided:{$sameMonth->id}",
        ], $this->rows($response));
        // A collection row carries the amount received, and an acceptance row the agreed price
        // (owner's round-4 test, 13 Dec 2026), so the API and the log page show the same figure.
        // The period's collected total is the sum of its collection rows.
        $this->assertSame([250, 380, 600, 250], array_column($response->json('data.rows'), 'amount'));
        $response->assertJsonPath('data.rows.1.request.collection.amount', 380)
            ->assertJsonPath('data.rows.1.request.decision.price', 400);

        $response = $this->log('2026-11')->assertOk()
            ->assertJsonPath('data.totals.collected', 0)
            ->assertJsonPath('data.totals.accepted', 1)
            ->assertJsonPath('data.totals.agreed', 400);
        $this->assertSame(["decided:{$fromNovember->id}"], $this->rows($response));
    }

    /**
     * Owner, round 5 (13 Dec 2026): money still to collect is one figure as of today, over every
     * accepted request not yet delivered and not cancelled, from any month, whichever period is
     * shown. A period's collected total stays tied to its collection rows, and says how many.
     */
    public function test_money_still_to_collect_is_one_figure_as_of_today_whatever_the_period(): void
    {
        $this->at('2026-12-20 10:00:00');
        $this->accepted('2026-11-10 09:00:00', null, 600);
        $shipped = $this->accepted('2026-12-02 09:00:00', null, 300);
        $shipped->forceFill(['status' => 'shipped'])->save();
        $this->accepted('2026-12-01 09:00:00', '2026-12-08 09:00:00', 250);
        $this->accepted('2026-11-01 09:00:00', '2026-12-09 09:00:00', 120, 110);
        $this->cancelled('2026-11-20 10:00:00', '2026-12-07 10:00:00', 900);
        $this->ended('rejected', '2026-12-05 10:00:00');

        foreach (['2026-12', '2026-11', 'w2026-12-19'] as $period) {
            $this->log($period)->assertOk()->assertJsonPath('data.pending', ['amount' => 900, 'count' => 2]);
        }
        $this->log('2026-12')
            ->assertJsonPath('data.totals.collected', 360)
            ->assertJsonPath('data.totals.collected_count', 2);
        $this->log('2026-11')->assertJsonPath('data.totals.collected_count', 0);
    }

    /** Owner, 12 Dec 2026 (54ب): a request cancelled after acceptance leaves the board for the log. */
    public function test_rejected_closed_and_cancelled_requests_count_apart(): void
    {
        $this->at('2026-12-20 10:00:00');
        $rejected = $this->ended('rejected', '2026-12-05 10:00:00', 'Out of stock');
        $closed = $this->ended('closed', '2026-12-06 10:00:00');
        $cancelled = $this->cancelled('2026-11-20 10:00:00', '2026-12-07 10:00:00');

        $response = $this->log('2026-12')->assertOk()
            ->assertJsonPath('data.totals', ['collected' => 0, 'collected_count' => 0, 'accepted' => 0, 'rejected' => 1, 'closed' => 1, 'cancelled' => 1, 'agreed' => 0])
            ->assertJsonPath('data.rows.0.amount', null)
            ->assertJsonPath('data.rows.1.amount', null)
            ->assertJsonPath('data.rows.2.amount', null)
            ->assertJsonPath('data.rows.0.request.cancellation.reason', 'The customer moved abroad')
            ->assertJsonPath('data.rows.2.request.decision.kind', 'rejected')
            ->assertJsonPath('data.rows.2.request.decision.reason', 'Out of stock');
        $this->assertSame(["cancelled:{$cancelled->id}", "decided:{$closed->id}", "decided:{$rejected->id}"], $this->rows($response));

        // The acceptance stays in its own month, counted as accepted.
        $response = $this->log('2026-11')->assertOk()
            ->assertJsonPath('data.totals', ['collected' => 0, 'collected_count' => 0, 'accepted' => 1, 'rejected' => 0, 'closed' => 0, 'cancelled' => 0, 'agreed' => 400]);
        $this->assertSame(["decided:{$cancelled->id}"], $this->rows($response));
    }

    public function test_the_side_rail_lists_every_period_up_to_now_with_its_totals(): void
    {
        $this->at('2026-12-20 10:00:00');
        $this->accepted('2026-10-15 09:00:00', '2026-12-03 09:00:00', 400);
        $this->ended('rejected', '2026-11-05 09:00:00');

        $periods = $this->log()->assertOk()->json('data.periods');
        $this->assertSame(['2026-12', '2026-11', '2026-10'], array_column($periods, 'key'));
        $this->assertSame([true, false, false], array_column($periods, 'current'));
        $this->assertSame([400, 0, 0], array_column($periods, 'collected'));
        $this->assertSame([0, 0, 1], array_column($periods, 'accepted'));
        $this->assertSame([0, 1, 0], array_column($periods, 'rejected'));
        $this->assertSame([1, 1, 1], array_column($periods, 'rows'));
        $this->assertSame('2026-10-01T00:00:00+03:00', $periods[2]['start']);

        // Weeks: from the week of 15 October (from Saturday 10 October) to this one.
        $weeks = $this->log('w2026-12-19')->assertOk()->json('data.periods');
        $this->assertCount(11, $weeks);
        $this->assertSame('w2026-12-19', $weeks[0]['key']);
        $this->assertSame('w2026-10-10', $weeks[10]['key']);
        $this->assertSame([1, 0], [$weeks[10]['accepted'], $weeks[10]['collected']]);
        $this->assertSame(['w2026-11-28', 400], [$weeks[3]['key'], $weeks[3]['collected']]);  // Thursday 3 December
    }

    public function test_an_empty_log_lists_only_the_current_period(): void
    {
        $this->at('2026-12-20 10:00:00');
        $this->request('awaiting_quote');

        $this->log()->assertOk()
            ->assertJsonPath('data.rows', [])
            ->assertJsonPath('data.totals.collected', 0)
            ->assertJsonCount(1, 'data.periods')
            ->assertJsonPath('data.periods.0.key', '2026-12');
    }

    public function test_a_malformed_or_future_period_is_422(): void
    {
        $this->at('2026-12-20 10:00:00');

        // A Sunday, no such month, a word, a day that does not exist, next month, next week.
        foreach (['w2026-12-06', '2026-13', 'december', 'w2026-02-30', '2027-01', 'w2026-12-26'] as $key) {
            $this->log($key)->assertStatus(422)->assertJsonValidationErrors('period');
        }
        // Any earlier period is fine, even one before the first request.
        $this->log('2025-01')->assertOk()->assertJsonPath('data.rows', []);
    }

    public function test_only_the_admin_reads_the_log(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore('branch-log@example.com');
        foreach ([$this->createOnlineManager(), $branchManager] as $staff) {
            $this->signInPortal($staff);
            $this->log()->assertForbidden();
        }

        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        auth()->forgetGuards();
        $this->log()->assertUnauthorized();
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-log@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    /** Round 4: a log row opens the request's conversation, as the board's cards do. */
    public function test_a_log_row_carries_the_request_conversation(): void
    {
        $this->at('2026-12-10 09:00:00');
        $talked = $this->accepted('2026-12-08 09:00:00');
        $quiet = $this->ended('rejected', '2026-12-09 09:00:00');
        $conversation = Conversation::query()->create([
            'kind' => 'customer_support',
            'status' => 'open',
            'created_by_user_id' => $this->admin->id,
            'customer_user_id' => $talked->customer->user_id,
            'subject' => 'طلب مخصص #'.$talked->id,
            'linked_type' => 'special_order',
            'linked_id' => $talked->id,
            'last_message_at' => '2026-12-08 08:00:00',
        ]);

        $rows = collect($this->log()->assertOk()->json('data.rows'))->keyBy('request.id');

        $this->assertSame($conversation->id, $rows[$talked->id]['request']['support_conversation']['id']);
        $this->assertSame('open', $rows[$talked->id]['request']['support_conversation']['status']);
        $this->assertArrayHasKey('support_conversation', $rows[$quiet->id]['request']);
        $this->assertNull($rows[$quiet->id]['request']['support_conversation']);
    }
}
