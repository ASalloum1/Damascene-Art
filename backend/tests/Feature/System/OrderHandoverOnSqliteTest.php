<?php

namespace Tests\Feature\System;

use App\Models\OrderItemAllocation;
use App\Models\StockTransfer;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Broadcasting\Broadcasters\NullBroadcaster;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Testing\TestResponse;
use PDO;
use PDOException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\HandsOverOrderPieces;
use Tests\Concerns\SendsRequestsFromProcesses;
use Tests\Concerns\UsesSqliteFile;
use Tests\TestCase;

/** Two places press on the same pieces, on a real SQLite file: the second waits, and reads what the first did (ADR 0064). */
class OrderHandoverOnSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use HandsOverOrderPieces;
    use SendsRequestsFromProcesses;
    use UsesSqliteFile;

    /** @return array<string, array{string, string, string}> who presses what, and the state in which the piece waits for it */
    public static function presses(): array
    {
        return [
            'hand over' => ['branchDoes', 'handoff', 'reserved'],
            'take it back' => ['branchDoes', 'undo-handoff', 'in_transit'],
            'report a shortage' => ['branchDoes', 'shortage', 'reserved'],
            'receive' => ['onlineDoes', 'receive', 'in_transit'],
        ];
    }

    #[DataProvider('presses')]
    public function test_a_press_waits_out_somebody_else_who_is_writing(string $who, string $action, string $state): void
    {
        $piece = $this->orderOf(1);
        $piece->update(['fulfillment_status' => $state]);
        $this->{$who}('messages', $piece, ['body' => 'signed in']);
        $writer = $this->holdWriteLockFor(150);

        $this->pressAgainAs($who, $action, $piece)->assertOk();

        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
    }

    /** Reverb can be slow, and nobody else can save while a request holds the lock. */
    #[DataProvider('presses')]
    public function test_the_open_pages_are_told_after_the_commit(string $who, string $action, string $state): void
    {
        $piece = $this->orderOf(1);
        $piece->update(['fulfillment_status' => $state]);
        $other = new PDO('sqlite:'.$this->folder.'/store.sqlite');
        $other->exec('PRAGMA busy_timeout = 0');
        $network = new class($other) extends NullBroadcaster
        {
            /** @var list<string> */
            public array $heard = [];

            public function __construct(private readonly PDO $other) {}

            public function broadcast(array $channels, $event, array $payload = []): void
            {
                try {
                    $this->other->exec('BEGIN IMMEDIATE');
                    $this->other->exec('ROLLBACK');
                    $this->heard[] = $event;
                } catch (PDOException) {
                    $this->heard[] = $event.' while nobody else could write';
                }
            }
        };
        Broadcast::extend('listening', fn () => $network);
        config(['broadcasting.default' => 'listening', 'broadcasting.connections.listening' => ['driver' => 'listening']]);

        $this->{$who}($action, $piece)->assertOk();

        $this->assertSame(['fulfillment.status.changed'], $network->heard);
    }

    /** The branch takes it back and the online store receives it at the same moment: exactly one wins, and the other is told why. */
    public function test_an_undo_and_a_receipt_at_the_same_moment_have_one_winner(): void
    {
        $piece = $this->orderOf(2);
        $branch = $this->sessionOf($this->branchManager);
        $online = $this->sessionOf($this->onlineManager);
        $wins = ['reserved' => 0, 'received' => 0];

        for ($round = 0; $round < 8; $round++) {
            $piece->update(['fulfillment_status' => 'in_transit', 'handed_off_by_user_id' => $this->branchManager->id, 'handed_off_at' => now(), 'received_at' => null]);
            [$undo, $receipt] = $this->atOnce([
                ["/api/store-manager/order-fulfillment-tasks/{$piece->id}/undo-handoff", $branch],
                ["/api/online-manager/orders/{$this->order->id}/allocations/{$piece->id}/receive", $online],
            ], $round % 2 === 1);

            $state = $piece->fresh()->fulfillment_status;
            $answers = json_encode([$undo, $receipt], JSON_UNESCAPED_UNICODE);
            if ($state === 'received') {
                $this->assertSame([409, 'handover.already_received', 200], [$undo['status'], $undo['body']['error_code'] ?? null, $receipt['status']], $answers);
            } else {
                $this->assertSame(['reserved', 200, 409, 'handover.taken_back'], [$state, $undo['status'], $receipt['status'], $receipt['body']['error_code'] ?? null], $answers);
            }
            $this->assertSame([[$state, 2]], $this->rows());
            $this->assertSame([[4, 0], [0, 0]], [$this->stockAt($this->branch), $this->stockAt($this->online)]);
            $wins[$state]++;
        }

        $this->assertSame(8, array_sum($wins));
    }

    /** The missing piece arrives while somebody chooses another source for it: it goes to the order or into the stock, never both. */
    public function test_a_late_arrival_and_a_replacement_at_the_same_moment_use_the_piece_once(): void
    {
        $piece = $this->orderOf(2);
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->onlineDoes('receive', $piece, ['quantity' => 1])->assertOk();
        $missing = OrderItemAllocation::query()->latest('id')->first();
        $transfer = StockTransfer::query()->sole();
        $balances = StoreStockBalance::query()->orderBy('id')->get()->map->getAttributes();
        $online = $this->sessionOf($this->onlineManager);

        for ($round = 0; $round < 6; $round++) {
            OrderItemAllocation::query()->where('id', '>', $missing->id)->delete();
            $missing->fresh()->update(['fulfillment_status' => 'shortage', 'received_at' => null, 'replaced_at' => null, 'replaced_by_allocation_id' => null]);
            $transfer->fresh()->update(['received_quantity' => 1, 'status' => 'shortage', 'completed_at' => null]);
            StoreStockBalance::query()->whereNotIn('id', $balances->pluck('id'))->delete();
            $balances->each(fn (array $row) => StoreStockBalance::query()->whereKey($row['id'])->update($row));
            [$replacement, $arrival] = $this->atOnce([
                ["/api/online-manager/orders/{$this->order->id}/allocations/{$missing->id}/replace", $online, ['source_store_id' => $this->branch->id]],
                ["/api/online-manager/transfers/{$transfer->id}/receipt", $online, ['quantity' => 1, 'idempotency_key' => 'late-'.$round]],
            ], $round % 2 === 1);

            $answers = json_encode([$replacement, $arrival], JSON_UNESCAPED_UNICODE);
            $this->assertSame(200, $arrival['status'], $answers);
            if ($missing->fresh()->fulfillment_status === 'received') {
                $this->assertSame(409, $replacement['status'], $answers);
                $this->assertSame([[4, 0], [0, 0]], [$this->stockAt($this->branch), $this->stockAt($this->online)]);
            } else {
                $this->assertSame(200, $replacement['status'], $answers);
                $this->assertSame([['received', 1], ['replaced', 1], ['reserved', 1]], $this->rows());
                $this->assertSame([[3, 0], [1, 0]], [$this->stockAt($this->branch), $this->stockAt($this->online)]);
            }
        }
    }

    /** `messages` signed the person in; the press itself is the only request that meets the other writer. */
    private function pressAgainAs(string $who, string $action, OrderItemAllocation $piece): TestResponse
    {
        return $this->postJson($who === 'branchDoes'
            ? "/api/store-manager/order-fulfillment-tasks/{$piece->id}/{$action}"
            : "/api/online-manager/orders/{$this->order->id}/allocations/{$piece->id}/{$action}");
    }

    /** @return array{array<string, string>, string} the cookies and the token of a signed in person */
    private function sessionOf(User $user): array
    {
        $this->signInPortal($user);

        return [$this->unencryptedCookies, $this->defaultHeaders['X-XSRF-TOKEN']];
    }

    /**
     * @param  list<array{0: string, 1: array{array<string, string>, string}, 2?: array<string, mixed>}>  $requests
     * @return list<array{status: int, body: array<string, mixed>}>
     */
    private function atOnce(array $requests, bool $lastFirst): array
    {
        $children = array_map(fn (array $request): array => $this->requestFromAnotherProcess(
            $this->folder.'/store.sqlite', $request[0], $request[2] ?? [], $request[1][0], $request[1][1],
            ['DB_BUSY_TIMEOUT' => '5000', 'CACHE_STORE' => 'array', 'BROADCAST_CONNECTION' => 'null', 'APP_KEY' => (string) config('app.key')],
        ), $requests);
        foreach ($lastFirst ? array_reverse($children) : $children as [, $pipes]) {
            fwrite($pipes[0], "go\n");
            fflush($pipes[0]);
        }

        return array_map(function (array $child): array {
            [$process, $pipes] = $child;
            $answer = json_decode(fgets($pipes[1]), true, flags: JSON_THROW_ON_ERROR);
            array_map(fclose(...), $pipes);
            $this->assertSame(0, proc_close($process));

            return $answer;
        }, $children);
    }
}
