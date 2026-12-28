<?php

namespace Tests\Feature\storeManagers;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\RestockRequest;
use App\Models\RestockRequestAllocation;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The transfers without the finished ones, and those a page at a time (#404): a year of work holds hundreds of them. */
class FinishedTransfersTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private Store $north;

    private Store $south;

    private Store $west;

    private User $northManager;

    private Product $tray;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->northManager] = $this->createStoreManagerWithStore('north@example.com', 'فرع الشمال');
        [$south] = $this->createStoreManagerWithStore('south@example.com', 'فرع الجنوب');
        [$west] = $this->createStoreManagerWithStore('west@example.com', 'فرع الغرب');
        $this->north = $this->northManager->storeManager->store;
        $this->south = $south->storeManager->store;
        $this->west = $west->storeManager->store;
        $this->tray = $this->createLegacyProduct($this->north, 'صينيّة مثمّنة');
    }

    public function test_the_stock_pages_can_leave_the_finished_ones_out_and_still_know_how_many_there_are(): void
    {
        $waiting = $this->transfer('awaiting_sender', $this->north, $this->south);
        $moving = $this->transfer('in_transit', $this->south, $this->north);
        $short = $this->transfer('shortage', $this->south, $this->west);
        foreach (['received', 'resolved', 'cancelled'] as $status) {
            $this->transfer($status, $this->north, $this->south, daysAgo: 1);
        }
        $this->transfer('received', $this->south, $this->west, daysAgo: 1);

        $this->signInPortal($this->createAdmin());
        $this->getJson('/api/admin/transfers?open=1')->assertOk()
            ->assertJsonPath('data.transfers.*.id', [$short->id, $moving->id, $waiting->id])
            ->assertJsonPath('data.finished_count', 4)
            ->assertJsonStructure(['data' => ['locations', 'products', 'balances']]);
        $this->getJson('/api/admin/transfers')->assertOk()->assertJsonCount(7, 'data.transfers');

        // A branch counts and sees only what comes to it or leaves it.
        $this->signInPortal($this->northManager);
        $this->getJson('/api/store-manager/transfers?open=1')->assertOk()
            ->assertJsonPath('data.transfers.*.id', [$moving->id, $waiting->id])
            ->assertJsonPath('data.finished_count', 3);
        $this->getJson('/api/store-manager/transfers?open=maybe')->assertUnprocessable();
    }

    public function test_the_pages_bring_every_finished_transfer_once_the_latest_first(): void
    {
        // Written in another order than they were finished in, and two of them finished in the same second.
        $ids = array_map(fn (int $daysAgo): int => $this->transfer('received', $this->north, $this->south, $daysAgo)->id, [1, 5, 3, 3, 2]);
        $latestFirst = [$ids[0], $ids[4], $ids[3], $ids[2], $ids[1]];
        $this->transfer('in_transit', $this->north, $this->south);
        $elsewhere = $this->transfer('received', $this->south, $this->west, daysAgo: 1);

        $this->signInPortal($this->northManager);
        $list = '/api/store-manager/transfers/finished?per_page=2';
        $first = $this->getJson($list)->assertOk()->assertJsonPath('data.page.remaining', 3);
        // What finishes between two pages neither hides a row nor brings one twice.
        $this->transfer('cancelled', $this->north, $this->south, daysAgo: 0);
        $second = $this->getJson("{$list}&cursor={$first->json('data.page.next_cursor')}")->assertOk()->assertJsonPath('data.page.remaining', 1);
        $third = $this->getJson("{$list}&cursor={$second->json('data.page.next_cursor')}")->assertOk()->assertJsonPath('data.page.next_cursor', null)->assertJsonPath('data.page.remaining', 0);

        $this->assertSame($latestFirst, [...$first->json('data.transfers.*.id'), ...$second->json('data.transfers.*.id'), ...$third->json('data.transfers.*.id')]);
        $this->getJson('/api/store-manager/transfers/finished?per_page=51')->assertUnprocessable();

        // One by its id, for a link to it: never one of other places, and never one that still goes on.
        $this->getJson("/api/store-manager/transfers/finished?transfer={$ids[1]}")->assertOk()->assertJsonPath('data.transfers.*.id', [$ids[1]]);
        $this->getJson("/api/store-manager/transfers/finished?transfer={$elsewhere->id}")->assertOk()->assertJsonCount(0, 'data.transfers');
    }

    public function test_every_typed_word_finds_the_product_the_numbers_or_the_places(): void
    {
        $asked = $this->transfer('received', $this->north, $this->south, daysAgo: 1);
        $restock = RestockRequest::query()->create(['store_id' => $this->south->id, 'requester_id' => $this->northManager->id, 'requester_name' => 'North']);
        $line = ProductRequest::query()->create([
            'type' => 'restock', 'status' => 'open', 'store_id' => $this->south->id, 'product_id' => $this->tray->id,
            'requester_id' => $this->northManager->id, 'requester_name' => 'North', 'restock_request_id' => $restock->id,
        ]);
        RestockRequestAllocation::query()->create(['product_request_id' => $line->id, 'stock_transfer_id' => $asked->id, 'source_store_id' => $this->north->id, 'quantity' => 1, 'created_by_user_id' => $this->northManager->id, 'idempotency_key' => 'one']);
        $box = $this->createLegacyProduct($this->north, 'صندوق صدف');
        $other = $this->transfer('received', $this->west, $this->south, daysAgo: 2, product: $box);

        $this->signInPortal($this->createAdmin());
        $found = fn (string $typed): array => $this->getJson('/api/admin/transfers/finished?q='.urlencode($typed))->assertOk()->json('data.transfers.*.id');
        $this->assertSame([$asked->id], $found('صينية مثمنة'));
        $this->assertSame([$asked->id], $found('الشمال الجنوب'));
        $this->assertSame([$asked->id], $found($restock->request_number));
        $this->assertSame([$asked->id], $found(sprintf('DA-%03d', $this->tray->id)));
        $this->assertSame([$other->id], $found($other->reference()));
        $this->assertSame([$asked->id, $other->id], $found('الجنوب'));
        $this->assertSame([], $found('صندوق الشمال'));
    }

    private function transfer(string $status, Store $from, Store $to, ?int $daysAgo = null, ?Product $product = null): StockTransfer
    {
        $product ??= $this->tray;

        return StockTransfer::query()->create([
            'from_store_id' => $from->id, 'to_store_id' => $to->id, 'product_id' => $product->id, 'product_name' => $product->name, 'quantity' => 1,
            'status' => $status, 'completed_at' => $daysAgo === null ? null : now()->subDays($daysAgo),
        ]);
    }
}
