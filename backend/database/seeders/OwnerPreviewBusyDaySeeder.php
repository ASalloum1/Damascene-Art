<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\PointOfSaleService;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProductCartService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\OrderRefusalService;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * A busy day for the owner's previews of the staff look (#404): a full product list for the point of
 * sale and enough orders, in every state, for a long orders list. Both staff E2E stacks run it after
 * their own seeders only when OWNER_PREVIEW_SEED=1; nothing else calls it, so E2E runs are unchanged.
 *
 * Every order goes through checkout, handoff, receipt, shipping, delivery, refusal or cancellation
 * like a real one, with the clock set back to its own time.
 *
 * OWNER_PREVIEW_PHOTOS may name a folder with the products' photos (1.jpg, 2.jpg …). They stay out of
 * the repository; without the folder each product keeps a placeholder picture.
 */
class OwnerPreviewBusyDaySeeder extends Seeder
{
    /** Photo number, name, English name, category, price, quantity at Downtown. */
    private const PRODUCTS = [
        [31, 'صندوق بنجوم من الصدف الأبيض', 'Box with white shell stars', 'صناديق صدف', 220, 9],
        [2, 'صندوق مربّع بزهور الصدف الأبيض', 'Square box with white shell flowers', 'صناديق صدف', 185, 14],
        [3, 'صينية مثمّنة محفورة ومطعّمة بالصدف', 'Carved octagonal tray with shell inlay', 'صواني صدف', 82.5, 21],
        [4, 'شنتة خشب بأربع نجوم من الصدف', 'Wooden clutch with four shell stars', 'شناتي خشب', 175, 7],
        [5, 'فازة قيشاني بحافة مسننة', 'Ceramic vase with a pointed rim', 'فازات قيشاني', 88, 12],
        [1, 'فازة قيشاني بخط عربي', 'Ceramic vase with Arabic calligraphy', 'فازات قيشاني', 130, 6],
        [6, 'صندوق طاولة زهر مطعّم بالصدف', 'Backgammon box with shell inlay', 'صناديق موزاييك', 260, 4],
        [7, 'علبة مجوهرات بأغصان الصدف', 'Jewellery box with shell branches', 'صناديق صدف', 120, 18],
        [8, 'صندوق مقبّب بالصدف الأزرق', 'Domed chest in blue shell', 'صناديق صدف', 215, 5],
        [18, 'صندوق مقبّب بالصدف والعنبر', 'Domed chest in shell and amber', 'صناديق صدف', 230, 8],
        [28, 'شنتة خشب بمقبض من الصدف', 'Wooden bag with a shell handle', 'شناتي خشب', 195, 10],
        [29, 'صندوق بأغصان الصدف الأبيض', 'Box with white shell branches', 'صناديق صدف', 190, 11],
        [30, 'صندوق بنجمة ودوائر من الصدف', 'Box with a star and circles in shell', 'صناديق صدف', 150, 16],
        [32, 'صندوق بنجوم من صدف أبالون', 'Box with abalone shell stars', 'صناديق صدف', 210, 6],
        [33, 'صندوق محفور ببتلات من الصدف', 'Carved box with shell petals', 'صناديق صدف', 160, 13],
        [34, 'صندوق موزاييك مثمّن', 'Octagonal mosaic box', 'صناديق موزاييك', 140, 9],
        [35, 'صينية بيضوية مزخرفة', 'Decorated oval tray', 'صواني صدف', 110, 15],
    ];

    private const CATEGORIES = [
        'صناديق صدف' => 'Shell boxes',
        'صواني صدف' => 'Shell trays',
        'شناتي خشب' => 'Wooden bags',
        'فازات قيشاني' => 'Ceramic vases',
        'صناديق موزاييك' => 'Mosaic boxes',
    ];

    private const CUSTOMERS = [
        ['لينا', 'سعد', 'lina.saad@example.com', '0944310101', 'دمشق', 'المزة، شارع الجلاء'],
        ['كريم', 'الحموي', 'karim.hamwi@example.com', '0944310102', 'حلب', 'العزيزية، شارع فارس الخوري'],
        ['نور', 'الأتاسي', 'nour.atassi@example.com', '0944310103', 'حمص', 'الإنشاءات، شارع البرازيل'],
        ['Maya', 'Richardson', 'maya.richardson@example.com', '0944310104', 'دمشق', 'Abu Rummaneh, Jawaharlal Nehru Street'],
        ['سامر', 'القدسي', 'samer.qudsi@example.com', '0944310105', 'اللاذقية', 'المشروع السابع، شارع 8 آذار'],
        ['رنا', 'العظم', 'rana.azem@example.com', '0944310106', 'دمشق', 'القصاع، برج الروس'],
        ['بشار', 'مردم بك', 'bashar.mardam@example.com', '0944310107', 'دمشق', 'الشعلان، شارع الحمرا'],
        ['هدى', 'الجابري', 'huda.jabri@example.com', '0944310108', 'حلب', 'الشهباء الجديدة'],
        ['طارق', 'صباغ', 'tarek.sabbagh@example.com', '0944310109', 'طرطوس', 'الكورنيش البحري'],
        ['ميساء', 'الخوري', 'maysaa.khoury@example.com', '0944310110', 'دمشق', 'باب توما، الشارع المستقيم'],
    ];

    private const REFUSED = 'refused';

    private Store $downtown;

    private User $onlineManager;

    /** @var array<int, Product> */
    private array $products = [];

    /** @var array<int, Customer> */
    private array $customers = [];

    private int $placed = 0;

    public function run(): void
    {
        // The seeder runs before Reverb starts and nobody is listening yet.
        config(['broadcasting.default' => 'null']);
        if (Product::query()->where('name', self::PRODUCTS[0][1])->exists()) {
            throw new RuntimeException('OwnerPreviewBusyDaySeeder.run: the preview products already exist; start from a fresh database.');
        }
        $this->downtown = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $this->onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();

        $this->seedProducts();
        $this->seedCustomers();
        Coupon::query()->firstOrCreate(['code' => 'PREVIEW20'], ['name' => 'Preview', 'type' => 'percentage', 'value' => 20, 'is_active' => true]);

        // Read once: every order moves the clock, and "today" would move with it.
        $today = Carbon::instance(BusinessDay::today()->start);
        $now = Carbon::now();
        $previous = Carbon::getTestNow();
        try {
            $this->seedEarlierDays($today);
            $this->seedSameDayLastWeek($today->copy()->subWeek());
            $this->seedToday($today, $now);
            $this->seedShopSales($today, $now);
        } finally {
            $this->setClock($previous);
        }
        $this->command?->info("Owner preview: {$this->placed} orders in every state.");
    }

    private function seedProducts(): void
    {
        $position = (int) Category::query()->max('position');
        $categories = [];
        foreach (self::CATEGORIES as $name => $english) {
            $categories[$name] = Category::query()->firstOrCreate(['name' => $name], ['name_en' => $english, 'position' => ++$position]);
        }
        OnlineSourcePreference::query()->updateOrCreate(['store_id' => $this->downtown->id], ['enabled' => true]);
        foreach (self::PRODUCTS as [$photo, $name, $english, $category, $price, $quantity]) {
            $product = Product::query()->create([
                'category_id' => $categories[$category]->id, 'name' => $name, 'name_en' => $english,
                'old_price' => $price, 'new_price' => $price, 'amount' => 0,
                'image' => $this->photo($photo), 'status' => 'available', 'qr_enabled' => true,
            ]);
            // The orders below take pieces from this balance; the branch keeps $quantity.
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $this->downtown->id, 'quantity' => $quantity + 40]);
            OnlineProductSourcePreference::query()->create(['product_id' => $product->id, 'store_id' => $this->downtown->id, 'visible' => true]);
            $this->products[] = $product;
        }
    }

    private function photo(int $number): string
    {
        $folder = (string) env('OWNER_PREVIEW_PHOTOS', '');
        $file = "{$folder}/{$number}.jpg";
        if ($folder === '' || ! is_file($file)) {
            return '/storage/wooden-box.jpg';
        }
        Storage::disk('public')->put("owner-preview/{$number}.jpg", (string) file_get_contents($file));

        return "/storage/owner-preview/{$number}.jpg";
    }

    private function seedCustomers(): void
    {
        foreach (self::CUSTOMERS as [$first, $last, $email, $phone]) {
            $user = app(BackofficeService::class)->createUser([
                'first_name' => $first, 'last_name' => $last, 'email' => $email, 'phone' => $phone,
                'role' => 'customers', 'password' => 'password123', 'status' => 'active',
            ]);
            $this->customers[] = Customer::query()->where('user_id', $user['id'])->firstOrFail();
        }
    }

    /** Three weeks behind us: most orders arrived, a few were cancelled or refused, the newest are on the way. */
    private function seedEarlierDays(Carbon $today): void
    {
        $endings = ['completed', 'completed', 'completed', 'cancelled', 'completed', 'completed', self::REFUSED, 'completed'];
        for ($index = 0; $index < 30; $index++) {
            $daysAgo = 21 - intdiv($index * 21, 30);
            $time = $today->copy()->subDays($daysAgo)->setTime(9 + ($index * 3) % 11, ($index * 17) % 60);
            $this->order($time, $index, $daysAgo <= 3 ? ['shipped', 'ready', 'shipped'][$index % 3] : $endings[$index % count($endings)]);
        }
    }

    /** A whole working day a week ago, online and in the shop: the homes compare today with it hour by hour. */
    private function seedSameDayLastWeek(Carbon $day): void
    {
        foreach ([2, 7, 8, 9, 10, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22] as $index => $hour) {
            $this->order($day->copy()->setTime($hour, ($index * 23) % 60), 60 + $index, 'completed');
        }
        $this->seedShopSales($day, $day->copy()->setTime(21, 0));
    }

    /** One sale at the counter for every hour the shop has been open. */
    private function seedShopSales(Carbon $day, Carbon $until): void
    {
        foreach (range(9, 20) as $index => $hour) {
            $time = $day->copy()->setTime($hour, ($index * 17 + 8) % 60);
            if ($time->greaterThan($until)) {
                return;
            }
            $this->setClock($time->utc());
            $product = $this->products[($index * 3 + $day->dayOfYear) % count($this->products)];
            app(PointOfSaleService::class)->confirmSale($this->downtown, $this->downtown->manager->user, [
                'confirmation_key' => (string) Str::uuid(),
                'items' => [['product_id' => $product->id, 'quantity' => 1]],
            ]);
        }
    }

    /** From the start of the business day until now, in every state an order passes through. */
    private function seedToday(Carbon $start, Carbon $now): void
    {
        $minutes = max(40, (int) $start->diffInMinutes($now) - 5);
        $states = ['ready', 'cancelled', 'in_transit', 'reserved', 'ready', 'shortage', 'reserved', 'in_transit', 'reserved',
            'ready', 'reserved', 'reserved', 'in_transit', 'reserved', 'reserved', 'shortage', 'reserved', 'reserved', 'reserved', 'reserved'];
        foreach ($states as $index => $state) {
            $this->order($start->copy()->addMinutes(intdiv($minutes * ($index + 1), count($states) + 1)), 30 + $index, $state, step: 0);
        }
    }

    /** @param int $step minutes between the steps of one order */
    private function order(\DateTimeInterface $time, int $index, string $state, int $step = 45): void
    {
        $clock = Carbon::instance($time)->utc();
        $this->setClock($clock);
        $order = $this->place($index);
        if ($state === 'reserved') {
            return;
        }
        $fulfillment = app(OnlineOrderFulfillmentService::class);
        $forward = fn () => $this->setClock($clock = $clock->copy()->addMinutes($step));
        $forward();
        if ($state === 'cancelled') {
            $fulfillment->cancelOrder($order->id, $this->onlineManager);

            return;
        }
        $allocations = OrderItemAllocation::query()->with('store.manager.user')
            ->whereHas('productCart', fn ($query) => $query->where('cart_id', $order->id))->orderBy('id')->get();
        foreach ($allocations as $position => $allocation) {
            $manager = $allocation->store->manager->user;
            if ($state === 'shortage' && $position === 0) {
                $fulfillment->reportShortage($allocation->store, $allocation->id, $manager, 'القطعة غير موجودة على الرف.');

                continue;
            }
            $fulfillment->handoff($allocation->store, $allocation->id, $manager);
        }
        if (in_array($state, ['shortage', 'in_transit'], true)) {
            return;
        }
        $forward();
        foreach ($allocations as $allocation) {
            $fulfillment->receive($order->id, $allocation->id, $this->onlineManager);
        }
        if ($state === 'ready') {
            return;
        }
        $forward();
        $fulfillment->shipOrder($order->id, $this->onlineManager, [6, 8.5, 12][$index % 3]);
        if ($state === 'shipped') {
            return;
        }
        $this->setClock($clock->copy()->addDay());
        if ($state === self::REFUSED) {
            app(OrderRefusalService::class)->refuse($order->id, $this->onlineManager, [
                'reason' => 'no_defect', 'note' => 'العميل لم يرد على المندوب.', 'destination_store_id' => $this->downtown->id,
            ]);

            return;
        }
        app(BackofficeService::class)->updateOrderStatus($order->id, 'completed');
    }

    private function place(int $index): Cart
    {
        $customer = $this->customers[$index % count($this->customers)];
        [$first, $last, , $phone, $city, $street] = self::CUSTOMERS[$index % count(self::CUSTOMERS)];
        $lines = [[($index * 5) % 17, 1 + $index % 2], [($index * 7 + 3) % 17, 1], [($index * 3 + 9) % 17, 1]];
        foreach (array_slice($lines, 0, 1 + $index % 3) as [$product, $count]) {
            app(ProductCartService::class)->store($customer, $this->products[$product]->id, $count);
        }
        $order = app(CustomerPortalService::class)->checkout($customer, [
            'country' => 'SY', 'city' => $city, 'street' => $street, 'zip_code' => '10011',
            'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
            'first_name' => $first, 'last_name' => $last, 'phone' => $phone,
        ]);
        $this->placed++;

        return Cart::query()->findOrFail($order['id']);
    }

    private function setClock(?\DateTimeInterface $now): void
    {
        $clock = $now === null ? null : Carbon::instance($now);
        Carbon::setTestNow($clock);
        CarbonImmutable::setTestNow($clock?->toImmutable());
    }
}
