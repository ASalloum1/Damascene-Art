<?php

namespace Tests\Feature\Demo;

use App\Models\Product;
use App\Models\User;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\CustomerReviewService;
use App\Services\customers\ProductCartService;
use App\Services\online\OnlineInventoryService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Support\SpecialOrderStatus;
use Carbon\CarbonImmutable;
use Database\Seeders\Demo\Demand;
use Database\Seeders\Demo\ShopBooks;
use Database\Seeders\Demo\ShopCalendar;
use Database\Seeders\Demo\ShopPlan;
use Database\Seeders\Demo\ShopSections;
use Database\Seeders\Demo\ShopStates;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use PDO;
use Tests\Support\DemoYear;
use Tests\TestCase;

/** What the demo shop holds after its months were played (#420). */
class DemoShopStoryTest extends TestCase
{
    /** What the customer of the film writes in the end (#410). */
    private const FILM_REVIEW = 'مفاجأة رائعة! الصندوق يشبه صندوق جدتي تماماً، وأمي فرحت به كثيراً. صنعة متقنة تفوق ما توقعت، شكراً لكم.';

    private static string $folder;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        self::$folder = DemoYear::folder();
        DemoYear::open(self::$folder.'/demo.sqlite');
        $this->travelTo(DemoYear::moment());
    }

    public function test_the_figures_of_every_place_agree_and_every_stage_can_be_found(): void
    {
        $this->assertSame([], app(ShopBooks::class)->differences());
        $this->assertSame([], app(ShopStates::class)->problems());
    }

    public function test_every_section_has_work_over_the_year_and_today(): void
    {
        $this->assertSame([], app(ShopSections::class)->problems());
        // What waits is a part of the year: a filter that lets every row through would say that all of it waits.
        foreach (app(ShopSections::class)->counts() as $section => $count) {
            $this->assertLessThan($count['year'], $count['waiting'] ?? 0, $section);
        }
    }

    public function test_the_office_and_the_branches_rest_on_their_days_off(): void
    {
        $papers = [
            ['conversation_messages', 'created_at', 'sender_user_id'], ['stock_transfers', 'created_at', 'created_by_user_id'],
            ['treasury_movements', 'posted_at', 'recorded_by_user_id'], ['vendor_invoices', 'received_at', 'recorded_by_user_id'],
        ];
        // The office and two branches rest on Friday, and the third branch on Sunday.
        $off = ['admin@example.com' => '5', 'online.manager@example.com' => '5', 'manager1@example.com' => '5', 'manager2@example.com' => '5', 'manager3@example.com' => '0'];
        foreach ($papers as [$table, $date, $who]) {
            foreach ($off as $email => $weekday) {
                // The last day has something from everybody, whichever weekday it is.
                $worked = DB::table($table)->join('users', 'users.id', '=', $who)->where('email', $email)->where("{$table}.{$date}", '<', '2027-01-08 21:00:00');
                $this->assertSame(0, $worked->whereRaw("strftime('%w', {$table}.{$date}, '+3 hours') = ?", [$weekday])->count(), "{$table} {$email}");
            }
        }
    }

    public function test_who_writes_about_an_order_is_somebody_it_happened_to(): void
    {
        $about = DB::table('conversations')->join('conversation_messages', 'conversation_id', '=', 'conversations.id')
            ->leftJoin('customer_return_requests', fn ($join) => $join->on('customer_return_requests.id', '=', 'linked_id')->where('linked_type', 'return_request'))
            ->join('carts', fn ($join) => $join->on('carts.id', '=', DB::raw("CASE linked_type WHEN 'order' THEN linked_id ELSE customer_return_requests.cart_id END")))
            ->leftJoin('customer_return_visits', 'customer_return_visits.cart_id', '=', 'carts.id')
            ->selectRaw('subject, shipped_at, completed_at, customer_return_visits.confirmed_at AS came_back_at, MIN(conversation_messages.created_at) AS first, MAX(conversation_messages.created_at) AS last')
            ->groupBy('conversations.id')->get()->keyBy('subject');

        foreach (['تأخر الطلب', 'تغيير عنوان التسليم', 'إلغاء قطعة من الطلب', 'المندوب لم يتصل', 'تأكيد موعد التسليم'] as $onItsWay) {
            $this->assertTrue($about[$onItsWay]->shipped_at < $about[$onItsWay]->first && $about[$onItsWay]->first < $about[$onItsWay]->completed_at, $onItsWay);
        }
        // This one ends with «it has just arrived», and the others before the parcel does.
        $this->assertGreaterThan($about['تأخر الطلب']->completed_at, $about['تأخر الطلب']->last);
        foreach (['شكر', 'لم تصل القطعة الثانية', 'وصلت قطعة متضررة', 'سؤال عن المرتجع'] as $received) {
            $this->assertGreaterThan($about[$received]->completed_at, $about[$received]->first, $received);
        }
        foreach (['وصلت قطعة متضررة', 'سؤال عن المرتجع'] as $toReturn) {
            $this->assertGreaterThan($about[$toReturn]->last, $about[$toReturn]->came_back_at, $toReturn);
        }
        $this->assertGreaterThan($about['المبلغ المرتجع ناقص']->came_back_at, $about['المبلغ المرتجع ناقص']->first);
    }

    public function test_what_happened_to_a_piece_fits_what_it_is_made_of(): void
    {
        $ceramic = DB::table('products')->join('categories', 'categories.id', '=', 'category_id')->whereIn('categories.name_en', ['Ceramic vases', 'Ceramic cups'])->select('products.id');
        $words = [
            ...DB::table('damaged_inventory_units')->whereIn('product_id', $ceramic)->pluck('repair_note'),
            ...DB::table('customer_return_visit_items')->join('product_carts', 'product_carts.id', '=', 'product_cart_id')->whereIn('product_id', $ceramic)->pluck('customer_return_visit_items.note'),
        ];

        $this->assertGreaterThan(8, count(array_filter($words)));
        $this->assertSame([], array_values(preg_grep('/خشب|صدف|غطاء|نحاس/u', array_filter($words))));
    }

    public function test_the_build_reaches_no_mailer_and_no_service_whatever_the_machine_is_set_to(): void
    {
        $this->assertSame([], array_unique(DemoYear::$reached));
        $this->assertSame(0, DB::table('jobs')->count());
    }

    public function test_a_shop_built_in_the_evening_for_the_next_morning_is_complete_and_can_be_put_back(): void
    {
        DemoYear::useStandInPhotos(self::$folder);
        $this->travelTo(CarbonImmutable::parse('2027-01-08 20:00', 'Asia/Damascus')->utc());

        $this->artisan('demo:check', ['--database' => self::$folder.'/demo.sqlite'])
            ->expectsOutputToContain('its figures agree')->assertSuccessful();
        $this->artisan('demo:reset', ['--database' => self::$folder.'/demo.sqlite'])
            ->expectsOutputToContain('is back as it was built')->assertSuccessful();
    }

    public function test_a_reset_during_somebody_elses_write_changes_nothing_and_says_so(): void
    {
        $writer = new PDO('sqlite:'.self::$folder.'/demo.sqlite');
        $writer->exec('BEGIN IMMEDIATE');
        $before = $this->content('demo.sqlite');

        $this->artisan('demo:reset', ['--database' => self::$folder.'/demo.sqlite', '--as-of' => DemoYear::AS_OF])
            ->expectsOutputToContain('Try again.')->assertFailed();

        $writer->exec('ROLLBACK');
        $this->assertSame($before, $this->content('demo.sqlite'));
    }

    public function test_the_check_names_what_a_rehearsal_has_used_up(): void
    {
        DemoYear::useStandInPhotos(self::$folder);
        $this->artisan('demo:check', ['--database' => self::$folder.'/demo.sqlite'])
            ->expectsOutputToContain('its figures agree')->assertSuccessful();

        copy(self::$folder.'/demo.sqlite', self::$folder.'/used.sqlite');
        DemoYear::open(self::$folder.'/used.sqlite');
        DB::table('carts')->where('status', 'refused')->update(['status' => 'completed']);
        DB::table('store_stock_balances')->where('quantity', '>', 0)->limit(1)->update(['quantity' => 999]);
        DB::table('vendor_invoices')->update(['status' => 'closed']);
        DB::table('branch_settlements')->whereIn('id', DB::table('branch_settlement_events')->select('branch_settlement_id'))->update(['sent_amount' => DB::raw('(SELECT SUM(amount) FROM branch_settlement_events WHERE branch_settlement_id = branch_settlements.id)')]);
        $this->artisan('demo:check', ['--database' => self::$folder.'/used.sqlite'])
            ->expectsOutputToContain('999 found.')->expectsOutputToContain('The shop has no order that is refused.')
            ->expectsOutputToContain('The shop has no payment that arrived short and waits for the admin.')
            ->expectsOutputToContain('Vendor invoices: nothing waits for somebody.')->assertFailed();
    }

    public function test_every_product_of_the_plan_is_in_the_shop_with_its_photos_and_both_languages(): void
    {
        $plan = ShopPlan::fromFile();
        $products = Product::query()->with('productImages')->get()->keyBy('name');

        $this->assertEqualsCanonicalizing(array_column($plan->products, 'name'), $products->keys()->all());
        foreach ($plan->products as $entry) {
            $product = $products[$entry['name']];
            $this->assertSame([$entry['name_en'], $entry['details_en'], (float) $entry['price']], [$product->name_en, $product->details_en, (float) $product->new_price]);
            $this->assertCount(count($entry['photos']), $product->productImages);
        }
    }

    public function test_a_customer_finds_the_products_by_the_other_words_people_use(): void
    {
        config(['product_search.key' => '']);
        $words = [
            'مصب' => 'دلة', 'dallah' => 'دلة', 'سوار' => 'إسوارة', 'bangle' => 'إسوارة', 'قلادة' => 'عقد', 'pendant' => 'عقد',
            'تعليقة مفاتيح' => 'بورتيكليه', 'keyring' => 'بورتيكليه', 'طربيزة' => 'طاولة', 'نرد' => 'طاولة زهر',
        ];
        foreach ($words as $typed => $name) {
            $found = $this->getJson('/api/customers/search?q='.rawurlencode($typed))->assertOk()->json('data.products.0.name');
            $this->assertStringContainsString($name, (string) $found, "«{$typed}»");
        }
    }

    /** A rebuilt shop can give another product the number that a photo had before, and the index keeps what it has under a number that is not later. */
    public function test_the_photo_search_takes_the_photos_of_a_rebuilt_shop(): void
    {
        $this->assertSame(DB::table('product_images')->count(), DB::table('product_image_visual_search_outbox')->count());
        $this->assertGreaterThan(time() - 3600, DB::table('product_image_visual_search_outbox')->min('revision'));
    }

    public function test_the_products_come_in_waves_over_the_year(): void
    {
        $plan = ShopPlan::fromFile();
        $today = CarbonImmutable::parse(DemoYear::AS_OF, 'Asia/Damascus')->startOfDay();
        $came = Product::query()->pluck('created_at', 'name')->map(fn (string $at): int => (int) CarbonImmutable::parse($at)->setTimezone($today->timezone)->startOfDay()->diffInDays($today));

        foreach ($plan->products as $key => $product) {
            $wanted = $plan->arrivals()[$key] ?? null;
            // A product a branch proposed comes when the admin has answered, a working day or two later.
            $wanted === null
                ? $this->assertGreaterThan(365, $came[$product['name']], $key)
                : $this->assertEqualsWithDelta($wanted, $came[$product['name']], 3, $key);
        }
    }

    /** The owner's order (#402): the shop shows the newest first, and it opens with the best pieces. */
    public function test_the_shop_opens_with_shell_and_mosaic_boxes_in_turn_and_ends_with_the_small_things(): void
    {
        $shown = Product::query()->with('category:id,name_en')->orderByDesc('created_at')->orderByDesc('id')->get()->pluck('category.name_en')->all();
        $boxes = ['Shell inlay boxes', 'Mosaic boxes'];

        $this->assertSame([...$boxes, ...$boxes, ...$boxes, ...$boxes], array_slice($shown, 0, 8));
        $all = count(array_intersect($shown, $boxes));
        $this->assertSame([], array_diff(array_slice($shown, 0, $all), $boxes));
        $this->assertSame(['Ceramic cups', 'Keychains and small gifts'], array_values(array_unique(array_slice($shown, -11))));
    }

    public function test_every_branch_sold_in_every_month_and_the_branches_differ(): void
    {
        $months = DB::table('in_store_sales')->selectRaw("store_id, strftime('%Y-%m', confirmed_at) AS month, COUNT(*) AS sales")->groupBy('store_id', 'month')->get();

        $this->assertCount(3 * 13, $months);
        $this->assertCount(3, $months->where('month', '2026-12')->pluck('sales')->unique());
        $days = DB::table('in_store_sales')->selectRaw('date(confirmed_at) AS day, COUNT(*) AS sales')->groupBy('day')->pluck('sales');
        $this->assertGreaterThan(3 * $days->min(), $days->max());
    }

    public function test_the_months_the_owner_approved_keep_about_their_size(): void
    {
        $sold = [
            ...DB::table('in_store_sales')->get(['confirmed_at AS at', 'total']),
            ...DB::table('carts')->whereIn('status', ['completed', 'returned'])->get(['placed_at AS at', DB::raw('COALESCE(total_price_after_coupon, total_price_before_coupon) AS total')]),
        ];
        $months = collect($sold)->groupBy(fn (object $sale): string => CarbonImmutable::parse($sale->at)->setTimezone('Asia/Damascus')->format('Y-m'))->map->sum('total');

        foreach (['2026-09' => 19_900, '2026-10' => 16_800, '2026-11' => 27_400] as $month => $approved) {
            $this->assertEqualsWithDelta($approved, $months[$month], 0.12 * $approved, $month);
        }
    }

    public function test_the_last_pieces_of_a_product_go_in_the_branchs_usual_sales(): void
    {
        $sales = DB::table('in_store_sales')->join('stores', 'stores.id', '=', 'store_id')
            ->selectRaw("stores.name AS branch, strftime('%Y-%m', confirmed_at, '+3 hours') AS month, COUNT(*) AS sales")->groupBy('branch', 'month')->get()->groupBy('branch');
        $plan = ShopPlan::fromFile();
        $planned = (new Demand($plan, new ShopCalendar(CarbonImmutable::parse(DemoYear::AS_OF, 'Asia/Damascus'))))->sales;
        foreach ($plan->branches as $key => $branch) {
            $this->assertSame(array_slice($planned[$key], 0, 12), $sales[$branch['name']]->sortBy('month')->pluck('sales')->take(12)->values()->all());
        }
    }

    public function test_the_staff_is_paid_every_full_month(): void
    {
        $months = DB::table('management_treasury_spendings')->where('category', 'salaries')->selectRaw("strftime('%Y-%m', posted_at) AS month")->orderBy('month')->pluck('month');

        $this->assertSame(['2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01'], $months->all());
    }

    public function test_customers_write_their_reviews_when_people_are_awake(): void
    {
        foreach (['rate_feedbacks', 'rate_feedback_products'] as $table) {
            $hours = DB::table($table)->selectRaw("CAST(strftime('%H', created_at, '+3 hours') AS INTEGER) AS hour")->pluck('hour');
            $this->assertGreaterThan(10, $hours->count());
            $this->assertGreaterThanOrEqual(9, $hours->min());
        }
    }

    public function test_the_conversation_of_a_finished_request_is_closed(): void
    {
        $finished = DB::table('special_orders')->join('conversations', 'linked_id', '=', 'special_orders.id')->where('linked_type', 'special_order')
            ->whereIn('special_orders.status', ['completed', ...SpecialOrderStatus::ENDED])->pluck('conversations.status');

        $this->assertGreaterThan(15, $finished->count());
        $this->assertSame(['closed'], $finished->unique()->all());
    }

    public function test_the_story_of_the_film_can_be_played(): void
    {
        copy(self::$folder.'/demo.sqlite', self::$folder.'/film.sqlite');
        DemoYear::open(self::$folder.'/film.sqlite');
        $plan = ShopPlan::fromFile();
        $boxes = Product::query()->whereIn('name', array_map(fn (string $box): string => $plan->products[$box]['name'], $plan->filmBoxes))->orderBy('new_price')->get();
        $prices = $boxes->pluck('new_price')->map(fn ($price): float => (float) $price);
        $this->assertGreaterThanOrEqual(3, $prices->count());
        $this->assertSame([], $prices->sliding(2)->filter(fn ($two): bool => $two->last() - $two->first() < 15)->all());
        $this->assertSame([], array_filter(app(OnlineInventoryService::class)->customerAvailability($boxes), fn (int $pieces): bool => $pieces < 1));

        $layan = User::query()->where('email', 'customer1@example.com')->firstOrFail()->customer;
        $online = User::query()->where('type', 'online-manager')->firstOrFail();
        foreach ($boxes as $box) {
            $this->assertFalse(DB::table('rate_feedback_products')->where('customer_id', $layan->id)->where('product_id', $box->id)->exists());
            app(ProductCartService::class)->store($layan, $box->id);
            $order = app(CustomerPortalService::class)->checkout($layan->fresh(), [
                'first_name' => 'ليان', 'last_name' => 'الأحمد', 'phone' => '0999000100', 'address_id' => $layan->addresses()->oldest('id')->value('id'),
                'payment_method' => 'cash_on_delivery', 'language' => 'ar', 'note' => null,
            ]);
            // Nothing else was in the cart, and no branch has to send anything first.
            $this->assertSame([$box->id], DB::table('product_carts')->where('cart_id', $order['id'])->pluck('product_id')->all());
            app(OnlineOrderFulfillmentService::class)->shipOrder($order['id'], $online, 4);
            app(OnlineOrderFulfillmentService::class)->deliverOrder($order['id'], $online);
            app(CustomerReviewService::class)->submitProductReview($layan, $box->id, ['rating' => 5, 'text' => self::FILM_REVIEW]);
        }
        $this->assertSame($boxes->count(), DB::table('rate_feedback_products')->where('feedback', self::FILM_REVIEW)->where('status', 'pending')->count());
        $this->assertStringNotContainsString('صندوق جدتي', (string) file_get_contents(database_path('demo/reviews.php')));
    }

    public function test_the_accounts_of_the_names_file_have_its_names_wherever_the_shop_names_them(): void
    {
        $written = array_column(ShopPlan::fromFile()->staff, null, 'email');
        foreach (require database_path('demo/customers.php') as $number => [$firstName, $lastName]) {
            $written['customer'.($number + 1).'@example.com'] = ['first_name' => $firstName, 'last_name' => $lastName];
        }
        $old = array_intersect_key($written, DemoYear::NAMES);
        $this->assertCount(count(DemoYear::NAMES), $old);
        $others = array_map(fn (array $person): string => "{$person['first_name']} {$person['last_name']}", array_diff_key($written, $old));
        // A vendor.
        $others[] = 'نور للكاميرات';

        // `demo:reset` puts the second file back.
        foreach (['demo.sqlite', 'demo.sqlite.built'] as $file) {
            $shop = new PDO('sqlite:'.self::$folder.'/'.$file, options: [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_COLUMN]);
            $names = array_intersect_key($shop->query("select email, first_name || ' ' || last_name from users")->fetchAll(PDO::FETCH_KEY_PAIR), $old);
            $this->assertEquals(array_map(fn (array $name): string => implode(' ', $name), DemoYear::NAMES), $names);
            $left = [];
            foreach ($shop->query("select name from sqlite_master where type = 'table'")->fetchAll() as $table) {
                foreach ($shop->query("select name from pragma_table_info('{$table}')")->fetchAll() as $column) {
                    foreach ($shop->query("select distinct \"{$column}\" from \"{$table}\" where typeof(\"{$column}\") = 'text'")->fetchAll() as $text) {
                        // Somebody else can have the same first name.
                        $text = "{$table}.{$column}" === 'users.first_name' ? '' : str_replace($others, '', $text);
                        foreach ($old as $email => $person) {
                            if (preg_match("/(?<!\p{L})({$person['first_name']}|:name)(?!\p{L})/u", $text)) {
                                $left[] = "{$table}.{$column}, {$email}: {$text}";
                            }
                        }
                    }
                }
            }
            $this->assertSame([], $left, $file);
        }

        [$customer, $online] = [DemoYear::NAMES['customer1@example.com'], DemoYear::NAMES['online.manager@example.com']];
        foreach ([
            'shippings' => ['recipient_name', implode(' ', $customer)], 'system_notifications' => ['description', implode(' ', $customer)],
            'conversation_messages' => ['body', "أهلاً {$customer[0]}"], 'rate_feedback_products' => ['public_reply', "شكراً {$customer[0]}"],
            'special_order_lines' => ['description', "«{$customer[0]}»"], 'order_fulfillment_messages' => ['actor_name', implode(' ', $online)],
            'restock_requests' => ['requester_name', implode(' ', $online)], 'product_requests' => ['reviewer_name', implode(' ', $online)],
        ] as $table => [$column, $words]) {
            $this->assertTrue(DB::table($table)->where($column, 'like', "%{$words}%")->exists(), "{$table}.{$column}");
        }
        $this->assertTrue(DB::table('conversation_messages')->where('body', 'like', "{$online[0]}، %")->exists());
    }

    public function test_the_customer_the_film_shows_only_in_lists_ordered_yesterday(): void
    {
        $orders = DB::table('carts')->join('customers', 'customers.id', '=', 'carts.customer_id')->join('users', 'users.id', '=', 'customers.user_id')
            ->where('users.email', 'customer121@example.com')->get(['carts.status', 'carts.placed_at']);

        $this->assertSame(['new'], $orders->pluck('status')->all());
        $this->assertSame('2027-01-08', CarbonImmutable::parse($orders[0]->placed_at, 'UTC')->setTimezone('Asia/Damascus')->toDateString());
    }

    public function test_nobody_shares_a_phone_number(): void
    {
        $this->assertSame([], DB::table('users')->groupBy('phone')->havingRaw('COUNT(*) > 1')->pluck('phone')->all());
    }

    public function test_two_products_are_sold_out_and_one_has_a_few_pieces_left(): void
    {
        $left = DB::table('store_stock_balances')->join('products', 'products.id', '=', 'product_id')
            ->selectRaw('products.name_en, SUM(quantity) AS pieces')->groupBy('product_id')->pluck('pieces', 'name_en');

        $ending = ['Box with shell star and circles' => 0, 'Cup with a swan-shaped saucer' => 0, 'Backgammon box with shell inlay' => 3];
        $this->assertEquals($ending, $left->only(array_keys($ending))->all());
        $this->assertGreaterThan(5, $left->except(array_keys($ending))->min());
    }

    public function test_the_big_tables_stand_only_in_the_branch_that_sells_them(): void
    {
        $places = DB::table('store_stock_balances')->join('stores', 'stores.id', '=', 'store_id')->join('products', 'products.id', '=', 'product_id')
            ->where('stores.kind', 'physical')->where('store_stock_balances.quantity', '>', 0)->where('products.name_en', 'Round table with shell roses')->pluck('stores.name_en');

        $this->assertSame(['Bab Sharqi Branch'], $places->all());
    }

    public function test_a_reset_puts_the_shop_back_without_building_it(): void
    {
        $path = self::$folder.'/demo.sqlite';
        $running = new PDO('sqlite:'.$path);
        $before = $this->content('demo.sqlite');
        $photo = DB::table('product_images')->orderBy('id')->value('image_path');
        $sent = DB::table('conversation_message_attachments')->orderBy('id')->value('path');
        Storage::disk('public')->put('product-images/1/of-another-database.jpg', 'kept');

        // What a rehearsal can do: sell, delete, and lose the photo of a product or of a message.
        $running->exec('DELETE FROM in_store_sale_items; DELETE FROM in_store_sales; DROP TABLE wish_lists');
        Storage::disk('public')->delete($photo);
        config(['demo.photos_path' => self::$folder.'/nowhere']);
        $this->artisan('demo:reset', ['--database' => $path, '--as-of' => '2027-01-09 23:30'])
            ->expectsOutputToContain('is back as it was built')->assertSuccessful();

        $this->assertSame($before, $this->content('demo.sqlite'));
        // The application that was open all along sees it.
        $this->assertGreaterThan(0, $running->query('SELECT COUNT(*) FROM wish_lists')->fetchColumn());
        Storage::disk('public')->assertExists($photo);
        Storage::disk('local')->assertExists($sent);
        $this->assertSame('kept', Storage::disk('public')->get('product-images/1/of-another-database.jpg'));

        // 00:30 on the 10th in Damascus is still the 9th in UTC. A later day needs a build, and here its photos are missing.
        $this->artisan('demo:reset', ['--database' => $path, '--as-of' => '2027-01-10 00:30'])
            ->expectsOutputToContain('is not in '.self::$folder.'/nowhere')->assertFailed();
    }

    public function test_a_reset_without_a_finished_copy_builds_the_same_shop_again(): void
    {
        DemoYear::useStandInPhotos(self::$folder);
        config(['demo.names_path' => self::$folder.'/names.json']);
        $before = $this->content('demo.sqlite');
        unlink(self::$folder.'/demo.sqlite.built');

        $this->artisan('demo:reset', ['--database' => self::$folder.'/demo.sqlite', '--as-of' => DemoYear::AS_OF])
            ->expectsOutputToContain('was built again')->assertSuccessful();

        $this->assertSame($before, $this->content('demo.sqlite'));
    }

    /** @return array<string, string> a fingerprint of each table's rows, without what the clock or chance chooses: the salted password hashes, and the numbers of the photos for the photo search */
    private function content(string $name): array
    {
        DemoYear::open(self::$folder.'/'.$name);
        $content = [];
        foreach (DB::table('sqlite_master')->where('type', 'table')->orderBy('name')->pluck('name') as $table) {
            $chosen = $table === 'product_image_visual_search_outbox' ? 'revision' : 'password';
            $rows = DB::table($table)->get()->map(fn (object $row): array => array_diff_key((array) $row, [$chosen => true]));
            $content[$table] = $rows->count().' '.hash('xxh128', $rows->toJson());
        }

        return $content;
    }
}
