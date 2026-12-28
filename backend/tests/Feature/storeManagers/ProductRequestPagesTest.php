<?php

namespace Tests\Feature\storeManagers;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\RestockRequest;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The list of product requests after a year of work: the open ones at once, the rest page by page (#404). */
class ProductRequestPagesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const ADMIN = '/api/admin/product-requests';

    private User $manager;

    private Store $store;

    private Product $box;

    private Product $tray;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->manager, , $this->store] = $this->createStoreManagerWithStore();
        $this->box = $this->createLegacyProduct($this->store, 'صندوق مثمّن');
        $this->tray = $this->createLegacyProduct($this->store, 'صينية نحاس');
    }

    public function test_the_open_list_holds_only_requests_that_still_wait(): void
    {
        $this->single('addition', 'approved', $this->box);
        $change = $this->single('modification', 'pending', $this->box);
        $this->restock(['fulfilled', 'closed']);
        // One line that waits keeps the whole request open.
        $half = $this->restock(['fulfilled', 'awaiting_purchase']);

        $this->signInPortal($this->createAdmin());
        $answer = $this->getJson(self::ADMIN.'?state=open')->assertOk()->assertJsonPath('data.page', null);

        $this->assertEqualsCanonicalizing([$change, $half], $answer->json('data.requests.*.id'));
    }

    public function test_a_page_brings_its_rows_with_the_counts_of_all_requests(): void
    {
        foreach (range(1, 11) as $_) {
            $this->single('addition', 'approved', $this->box);
        }
        $change = $this->single('modification', 'rejected', $this->tray);
        $newest = $this->restock(['fulfilled', 'fulfilled']);
        $this->signInPortal($this->createAdmin());

        $first = $this->getJson(self::ADMIN.'?page=1&per_page=10')->assertOk()
            ->assertJsonCount(10, 'data.requests')->assertJsonCount(10, 'data.page.rows')
            ->assertJsonPath('data.page.total', 13)
            ->assertJsonPath('data.page.counts', ['all' => 13, 'restock' => 1, 'addition' => 11, 'modification' => 1]);
        $this->assertSame([$newest, $change], array_slice($first->json('data.page.rows.*.request_id'), 0, 2));
        $this->assertSame($newest, $first->json('data.requests.0.id'));

        $second = $this->getJson(self::ADMIN.'?page=2&per_page=10')->assertOk()->assertJsonCount(3, 'data.requests');
        $this->assertSame([], array_intersect($first->json('data.requests.*.id'), $second->json('data.requests.*.id')));

        // The type narrows the rows, and the counts still speak of the whole list.
        $this->getJson(self::ADMIN.'?page=1&type=modification')->assertOk()
            ->assertJsonPath('data.page.total', 1)->assertJsonPath('data.page.counts.all', 13)->assertJsonPath('data.requests.0.id', $change);
        $this->getJson(self::ADMIN.'?page=1&sort=oldest')->assertOk()->assertJsonPath('data.page.rows.12.request_id', $newest);
        $this->getJson(self::ADMIN.'?page=9')->assertOk()->assertJsonCount(0, 'data.requests')->assertJsonPath('data.page.total', 13);
    }

    public function test_a_page_is_searched_by_number_product_code_and_store(): void
    {
        $box = $this->single('addition', 'approved', $this->box);
        $refill = $this->restock(['fulfilled', 'fulfilled']);
        $new = $this->single('addition', 'rejected', null, ['name' => 'علبة شطرنج']);
        $this->signInPortal($this->createAdmin());

        foreach ([
            'مثمن' => [$box, $refill],                       // as people type it, without the marks
            'صينيه نحاس' => [$refill],                       // any order of words, ه for ة
            'PR-'.str_pad((string) $box, 6, '0', STR_PAD_LEFT) => [$box],
            Product::qrCodeForId($this->tray->id) => [$refill],
            'شطرنج' => [$new],                               // a card that never came to be
            $this->store->name => [$box, $refill, $new],
            'لا شيء' => [],
        ] as $typed => $expected) {
            $answer = $this->getJson(self::ADMIN.'?page=1&q='.urlencode($typed))->assertOk();
            $this->assertEqualsCanonicalizing($expected, $answer->json('data.requests.*.id'), "«{$typed}»");
        }
    }

    public function test_by_name_a_page_has_one_row_for_each_product_that_was_asked_for(): void
    {
        $refill = $this->restock(['fulfilled', 'closed']);
        $box = $this->single('addition', 'approved', $this->box, ['name' => $this->box->name]);
        $this->signInPortal($this->createAdmin());
        $lines = ProductRequest::query()->whereNotNull('restock_request_id')->orderBy('id')->pluck('id');

        // «صندوق» before «صينية», and the later of two requests for one product first.
        $this->getJson(self::ADMIN.'?page=1&sort=name')->assertOk()
            ->assertJsonCount(2, 'data.requests')
            ->assertJsonPath('data.page.total', 3)
            ->assertJsonPath('data.page.rows', [
                ['request_id' => $box, 'line_id' => null],
                ['request_id' => $refill, 'line_id' => $lines[0]],
                ['request_id' => $refill, 'line_id' => $lines[1]],
            ]);
        // A row is one product, so the search looks at that product and not at the others of its request.
        $this->getJson(self::ADMIN.'?page=1&sort=name&q='.urlencode('صينية'))->assertOk()
            ->assertJsonPath('data.page.rows', [['request_id' => $refill, 'line_id' => $lines[1]]]);
    }

    public function test_a_link_finds_its_request_in_any_state(): void
    {
        $box = $this->single('addition', 'approved', $this->box);
        $refill = $this->restock(['closed']);
        $this->signInPortal($this->createAdmin());

        foreach ([$box, $refill] as $id) {
            $this->getJson(self::ADMIN."?request={$id}")->assertOk()->assertJsonCount(1, 'data.requests')->assertJsonPath('data.requests.0.id', $id);
        }
        $this->getJson(self::ADMIN.'?request=999')->assertOk()->assertJsonCount(0, 'data.requests');
        // The number of a line is not the number of a request.
        $line = ProductRequest::query()->whereNotNull('restock_request_id')->value('id');
        $this->getJson(self::ADMIN."?request={$line}")->assertOk()->assertJsonCount(0, 'data.requests');
    }

    public function test_every_role_pages_through_its_own_requests_only(): void
    {
        [$other, , $otherStore] = $this->createStoreManagerWithStore('other@example.com', 'Other Store');
        $mine = $this->single('addition', 'approved', $this->box);
        $refill = $this->restock(['fulfilled']);
        $theirs = $this->single('addition', 'approved', $this->box, [], $other, $otherStore);

        $this->signInPortal($this->manager);
        $branch = $this->getJson('/api/store-manager/product-requests?page=1')->assertOk()->assertJsonPath('data.page.counts.all', 2);
        $this->assertEqualsCanonicalizing([$mine, $refill], $branch->json('data.requests.*.id'));
        $this->getJson("/api/store-manager/product-requests?request={$theirs}")->assertOk()->assertJsonCount(0, 'data.requests');

        // The online manager reviews new products and changes of all branches, not the refills.
        $this->signInPortal($this->createOnlineManager());
        $review = $this->getJson('/api/online-manager/product-requests?page=1')->assertOk()->assertJsonPath('data.page.counts.restock', 0);
        $this->assertEqualsCanonicalizing([$mine, $theirs], $review->json('data.requests.*.id'));
        $this->getJson("/api/online-manager/product-requests?request={$refill}")->assertOk()->assertJsonCount(0, 'data.requests');
        $this->getJson('/api/online-manager/product-requests/mine?page=1')->assertOk()->assertJsonPath('data.page.total', 0);
    }

    public function test_a_page_asks_the_database_as_often_after_a_year_as_on_the_first_day(): void
    {
        $this->signInPortal($this->createAdmin());
        $queries = function (): int {
            DB::enableQueryLog();
            DB::flushQueryLog();
            $this->getJson(self::ADMIN.'?page=1&per_page=10')->assertOk();

            return count(DB::getQueryLog());
        };
        $fill = fn (int $times) => array_map(fn (): array => [$this->restock(['fulfilled']), $this->single('addition', 'approved', $this->box)], range(1, $times));

        $fill(5);
        $few = $queries();
        $fill(20);
        $this->assertLessThanOrEqual($few, $queries());
    }

    #[DataProvider('wrongFilters')]
    public function test_a_filter_that_does_not_exist_is_refused(string $query, string $field): void
    {
        $this->signInPortal($this->createAdmin());
        $this->getJson(self::ADMIN."?{$query}")->assertUnprocessable()->assertJsonValidationErrors($field);
    }

    /** @return array<string, array{string, string}> */
    public static function wrongFilters(): array
    {
        return [
            'an unknown state' => ['state=closed', 'state'],
            'no first page' => ['page=0', 'page'],
            'too many rows' => ['page=1&per_page=5000', 'per_page'],
            'an unknown order' => ['page=1&sort=price', 'sort'],
            'a broken link' => ['request=restock-x', 'request'],
            'a list as status' => ['status[]=pending', 'status'],
        ];
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'pages-online@example.com',
            'password' => 'password123', 'type' => 'online-manager', 'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    /** @param array<string, mixed> $proposal */
    private function single(string $type, string $status, ?Product $product, array $proposal = [], ?User $by = null, ?Store $store = null): int
    {
        $by ??= $this->manager;
        $this->travel(1)->minutes();

        return ProductRequest::query()->create([
            'type' => $type, 'status' => $status, 'requester_id' => $by->id, 'requester_name' => 'Manager', 'store_id' => ($store ?? $this->store)->id,
            'product_id' => $product?->id, 'quantity' => 1, 'proposal' => $proposal,
        ])->id;
    }

    /** A refill of the box and, with a second state, of the tray. @param list<string> $states */
    private function restock(array $states): string
    {
        $this->travel(1)->minutes();
        $refill = RestockRequest::query()->create(['requester_id' => $this->manager->id, 'requester_name' => 'Manager', 'store_id' => $this->store->id]);
        foreach ($states as $index => $status) {
            ProductRequest::query()->create([
                'type' => 'restock', 'status' => $status, 'restock_request_id' => $refill->id, 'requester_id' => $this->manager->id, 'requester_name' => 'Manager',
                'store_id' => $this->store->id, 'product_id' => [$this->box, $this->tray][$index]->id, 'quantity' => 2,
            ]);
        }

        return "restock-{$refill->id}";
    }
}
