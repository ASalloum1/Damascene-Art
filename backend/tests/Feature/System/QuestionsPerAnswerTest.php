<?php

namespace Tests\Feature\System;

use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\Support\DemoYear;
use Tests\Support\MoreRows;
use Tests\TestCase;

/**
 * An answer must not ask the database more often because the shop has more rows (#404). Every reading address of the
 * server is asked over the demo shop's whole year, and again when the shop has several times as many of everything.
 * A new address is measured without a line here.
 */
class QuestionsPerAnswerTest extends TestCase
{
    /** The person who asks the addresses of each part of the server. */
    private const PEOPLE = [
        'admin' => ['admin@example.com'], 'online-manager' => ['online.manager@example.com'], 'store-manager' => ['manager1@example.com'],
        'customers' => ['customer1@example.com'], 'staff' => ['admin@example.com', 'online.manager@example.com', 'manager1@example.com'],
    ];

    /**
     * Addresses that give a file, wait for a phone or for one certain number, or are closed: the branches' contact messages,
     * and the orders of a branch from the time before allocations, of which the year has none.
     */
    private const NOT_ASKED = '#/pictures/|/attachments/|/preview$|/pairing-codes/|/scene/themes$|/return-orders$'
        .'|^api/customers/restorations/\{|^api/store-manager/(messages|orders/\{order\})$#';

    /**
     * How often an answer may ask one and the same question. More means that somebody asks for each row, also in a list
     * that shows a page of 25 and so never grows. The shop has five places: one question for each of them is allowed,
     * because the shop does not get more places when it has more work.
     */
    private const SAME_QUESTION = 6;

    /** These show the cash of every place, and for each one ask who counted it, who moved it or where it went. */
    private const SEVERAL_FOR_EACH_PLACE = [
        'api/admin/dashboard' => 12, 'api/admin/treasury' => 12, 'api/admin/reports/financial' => 7, 'api/admin/treasury/management' => 8, 'api/online-manager/dashboard' => 7,
    ];

    /**
     * Tables that may be read from start to end for every row of another. There are a dozen categories, and a customer's
     * own orders are few. Everywhere else that costs rows times rows: with 16 times the demo year, a page took 40 seconds.
     */
    private const READ_WHOLE_FOR_EACH = [
        'api/admin/categories' => 'products', 'api/customers/store-feedback/pending' => 'rate_feedbacks',
    ];

    /** The lines of what an opened page shows. */
    private const LINES = [
        'conversation_messages', 'order_fulfillment_messages', 'order_item_allocation_events', 'order_item_allocations', 'product_carts',
        'product_images', 'restock_request_events', 'review_moderation_events', 'special_order_lines', 'stock_transfer_events',
        'vendor_invoice_notes', 'vendor_invoice_payments',
    ];

    public function test_an_answer_does_not_ask_more_often_because_there_are_more_rows(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $path = DemoYear::folder().'/more-rows.sqlite';
        copy(DemoYear::folder().'/demo.sqlite', $path);
        DemoYear::open($path);
        $this->travelTo(DemoYear::moment());

        $addresses = $this->addresses();
        $few = $this->questions($addresses);
        $more = new MoreRows;
        $more->ofTheSameCustomers();
        $more->ofEverything();
        $more->of(self::LINES);
        $many = $this->questions($addresses);

        $faults = $this->readWholeForEach($few);
        foreach ($few as $address => $before) {
            $after = $many[$address];
            if ($before['status'] !== 200 || $after['status'] !== 200) {
                $faults[] = "{$address} answers {$before['status']} and then {$after['status']}";
            }
            if (count($after['asked']) > count($before['asked'])) {
                $faults[] = "{$address} asks ".count($before['asked']).' questions and then '.count($after['asked']).$this->grown($before['asked'], $after['asked']);
            }
            $allowed = self::SEVERAL_FOR_EACH_PLACE[strtok($address, ' ')] ?? self::SAME_QUESTION;
            $often = array_filter(array_count_values($after['asked']), fn (int $times): bool => $times > $allowed);
            if ($often !== []) {
                arsort($often);
                $faults[] = "{$address} asks the same question ".max($often).' times: '.array_key_first($often);
            }
        }
        $this->assertSame([], $faults);
    }

    /** @return list<array{string, string}> who asks, and what */
    private function addresses(): array
    {
        $addresses = [];
        foreach (app('router')->getRoutes() as $route) {
            /** @var Route $route */
            $part = explode('/', $route->uri())[1] ?? '';
            if (! in_array('GET', $route->methods(), true) || ! str_starts_with($route->uri(), 'api/') || ! isset(self::PEOPLE[$part]) || preg_match(self::NOT_ASKED, $route->uri())) {
                continue;
            }
            foreach (self::PEOPLE[$part] as $email) {
                // The branches do not write to customers.
                if (str_starts_with($email, 'manager') && str_starts_with($route->uri(), 'api/staff/support-conversations')) {
                    continue;
                }
                $addresses[] = [$email, $this->opened($route->uri(), $email)];
            }
        }
        $this->assertGreaterThan(100, count($addresses));

        return $addresses;
    }

    /** The address of the thing with the most lines, among those that this person may open. */
    private function opened(string $uri, string $email): string
    {
        $user = User::query()->where('email', $email)->firstOrFail();
        $store = fn () => DB::table('stores')->join('store_managers', 'store_managers.id', '=', 'store_manager_id')->where('user_id', $user->id)->value('stores.id');
        $most = fn (string $lines, string $of) => DB::table($lines)->whereNotNull($of)->groupBy($of)->orderByRaw('count(*) desc')->orderBy($of);

        return preg_replace_callback('/\{(\w+)\??\}/', fn (array $part): string => (string) match ($part[1]) {
            'order' => $most('product_carts', 'cart_id')
                ->whereIn('cart_id', DB::table('order_item_allocations')->join('product_carts', 'product_carts.id', '=', 'product_cart_id')
                    ->when($user->type === 'store-manager', fn ($query) => $query->where('store_id', $store()))->select('cart_id'))
                ->value('cart_id'),
            'cart' => $most('product_carts', 'cart_id')->whereIn('cart_id', DB::table('carts')->where('customer_id', $user->customer->id)->whereNotNull('placed_at')->select('id'))->value('cart_id'),
            'product' => str_starts_with($uri, 'api/store-manager/products/{product}') && ! str_ends_with($uri, 'images')
                ? DB::table('store_stock_balances')->where('store_id', $store())->orderByDesc('quantity')->value('product_id')
                : $most('product_images', 'product_id')->value('product_id'),
            'productRequest' => $most('restock_request_events', 'product_request_id')->value('product_request_id'),
            'specialOrder' => $most('special_order_lines', 'special_order_id')
                ->when($user->type === 'customers', fn ($query) => $query->whereIn('special_order_id', DB::table('special_orders')->where('customer_id', $user->customer->id)->select('id')))->value('special_order_id'),
            'conversation' => $most('conversation_messages', 'conversation_id')
                ->whereIn('conversation_id', DB::table('conversations')
                    ->when($user->type === 'customers', fn ($query) => $query->where('customer_user_id', $user->id))
                    ->when(str_contains($uri, 'staff/support'), fn ($query) => $query->whereNotNull('customer_user_id'))
                    ->when(str_contains($uri, 'internal'), fn ($query) => $query->whereNull('customer_user_id')->whereIn('id', DB::table('conversation_participants')->where('user_id', $user->id)->select('conversation_id')))
                    ->select('id'))->value('conversation_id'),
            'store' => DB::table('stores')->where('kind', 'physical')->orderBy('id')->value('id'),
            'user' => DB::table('customers')->where('id', $most('carts', 'customer_id')->value('customer_id'))->value('user_id'),
            'count' => DB::table('treasury_cash_counts')->max('id'),
            'category' => $most('products', 'category_id')->value('category_id'),
            'source' => 'product',
            'review' => $most('review_moderation_events', 'review_id')->where('review_type', 'product')->value('review_id'),
            default => $this->fail("Say which {$part[1]} the test opens at {$uri}."),
        }, $uri);
    }

    /**
     * @param  list<array{string, string}>  $addresses
     * @return array<string, array{status: int, asked: list<string>, queries: list<QueryExecuted>}>
     */
    private function questions(array $addresses): array
    {
        $asked = null;
        $queries = [];
        DB::listen(function (QueryExecuted $query) use (&$asked, &$queries): void {
            if ($asked !== null) {
                $asked[] = preg_replace('/ in \([^()]*\)/', ' in (…)', $query->sql);
                $queries[] = $query;
            }
        });
        $answers = [];
        foreach (collect($addresses)->groupBy(0) as $email => $ofThisPerson) {
            $this->signInPortal(User::query()->where('email', $email)->firstOrFail());
            foreach ($ofThisPerson as [, $address]) {
                // Asked once before, so that what a process keeps for its next answers is not counted as a difference.
                $this->getJson($address);
                [$asked, $queries] = [[], []];
                $status = $this->getJson($address)->getStatusCode();
                $answers["{$address} ({$email})"] = ['status' => $status, 'asked' => $asked, 'queries' => $queries];
                $asked = null;
            }
        }

        return $answers;
    }

    /**
     * SQLite only: its own plan of each question, a search inside a search that has no index to look into. PostgreSQL
     * writes its plans in other words.
     *
     * @param  array<string, array{queries: list<QueryExecuted>}>  $answers
     * @return list<string>
     */
    private function readWholeForEach(array $answers): array
    {
        $faults = [];
        foreach ($answers as $address => $answer) {
            foreach (collect($answer['queries'])->unique('sql')->filter(fn (QueryExecuted $query): bool => str_contains($query->sql, '(select ')) as $query) {
                $inside = [];
                foreach (DB::select("explain query plan {$query->sql}", $query->bindings) as $step) {
                    $inside[$step->id] = str_starts_with($step->detail, 'CORRELATED') || ($inside[$step->parent] ?? false);
                    if ($inside[$step->id] && preg_match('/^SCAN (\w+)$/', $step->detail, $table) && (self::READ_WHOLE_FOR_EACH[strtok($address, ' ')] ?? null) !== $table[1]) {
                        $faults[] = "{$address} reads the whole of {$table[1]} for every row, it needs an index: {$query->sql}";
                    }
                }
            }
        }

        return array_values(array_unique($faults));
    }

    /**
     * @param  list<string>  $before
     * @param  list<string>  $after
     */
    private function grown(array $before, array $after): string
    {
        $before = array_count_values($before);
        $grown = array_filter(array_map(fn (int $times, string $question): int => $times - ($before[$question] ?? 0), $counts = array_count_values($after), array_keys($counts)));
        arsort($grown);

        return ', most of all: '.array_keys($counts)[array_key_first($grown)];
    }
}
