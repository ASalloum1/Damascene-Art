<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Services\customers\ProductCartService;
use App\Services\customers\WishListService;
use App\Services\online\OnlineOrderFulfillmentService;
use Closure;

/**
 * The orders that are written, not left to chance: the customer shown at the defense has one at every
 * stage, and nine more customers have what an online manager or a branch must still deal with.
 */
final readonly class CustomerScenes
{
    /** A vase that each branch is the first to send for the online store. */
    private const VASES = ['bab-sharqi' => 'blue-flower-vase', 'hamidiyah' => 'crown-vase', 'salihiyah' => 'love-vase'];

    public function __construct(
        private ShopFloor $floor,
        private Customers $customers,
        private OnlineOrders $orders,
        private Returns $returns,
        private Reviews $reviews,
    ) {}

    public function plan(): void
    {
        $this->planMainCustomer();
        $this->planUnfinishedOrders();
        $this->planReturns();
        // One review was shown by the seven-day rule, and two wait longer than they should.
        $this->order(8, ['twin-star-box' => 1, 'lattice-tray' => 1], ordered: 18, arrived: 15, shipped: 15, delivered: 12, next: function (Cart $order): void {
            $this->floor->onDay(10, 0.7, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('twin-star-box'), $this->reviews->scene('shown-by-itself'), decide: false));
            $this->floor->onDay(5, 0.6, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('lattice-tray'), $this->reviews->scene('late-product'), decide: false));
            $this->floor->onDay(4, 0.7, fn () => $this->reviews->aboutStore($order, $this->reviews->scene('late-store'), decide: false));
        });
        $this->order(8, ['verse-vase' => 1, 'octagon-box' => 1], ordered: 8, arrived: 6, shipped: 6, delivered: 3, next: function (Cart $order): void {
            $this->floor->onDay(1, 0.7, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('octagon-box'), $this->reviews->scene('unread-product'), decide: false));
            $this->floor->onDay(0, 0.3, fn () => $this->reviews->aboutStore($order, $this->reviews->scene('unread-store'), decide: false));
            $this->floor->onDay(0, 0.35, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('verse-vase'), $this->reviews->scene('todays-product'), decide: false));
        });
    }

    private function planMainCustomer(): void
    {
        $main = Customers::MAIN;
        $this->planMainCustomersYear($main);
        $this->order($main, ['jewellery-box' => 1, 'hand-mirror' => 1], ordered: 82, arrived: 80, shipped: 80, delivered: 79, next: function (Cart $order): void {
            $this->floor->onDay(77, 0.4, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('jewellery-box'), $this->reviews->scene('main-box')));
            $this->floor->onDay(77, 0.5, fn () => $this->reviews->aboutStore($order, $this->reviews->scene('main-store')));
            $this->floor->onDay(76, 0.6, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('hand-mirror'), $this->reviews->scene('main-mirror')));
        });
        $this->order($main, ['wavy-tray' => 2], ordered: 47, arrived: 45, shipped: 45, delivered: 44, next: function (Cart $order): void {
            $note = 'اشتريت صينيتين وواحدة تكفيني.';
            $this->floor->onDay(44, 0.9, fn () => $this->returns->request($order, [['customer_preference', $note]]));
            $this->floor->atPlace('hamidiyah', 42, 0.4, fn () => $this->returns->visit($order, 'hamidiyah', [['accepted_sellable', 'customer_preference', $note]]));
        });
        $this->order($main, ['crown-vase' => 1], ordered: 20, next: fn (Cart $order) => $this->floor->onDay(20, 0.6, fn () => $this->orders->cancel($order)));
        // Its return window is still open, and one of its two products has no review yet.
        $this->order($main, ['flower-box' => 1, 'vine-tray' => 1], ordered: 7, arrived: 4, shipped: 3, delivered: 2, next: function (Cart $order): void {
            $this->floor->onDay(1, 0.9, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('flower-box'), $this->reviews->scene('main-waits'), decide: false));
        });
        $this->order($main, ['verse-vase' => 1], ordered: 6, arrived: 3, shipped: 2);
        $this->order($main, ['pearl-star-box' => 1], ordered: 4, arrived: 1);
        $this->floor->onDay(0, 0.2, fn () => $this->orderToday($main));
        $this->floor->onDay(0, 0.8, function () use ($main): void {
            foreach (['octagon-box', 'star-clutch'] as $product) {
                app(ProductCartService::class)->store($this->customers->get($main), $this->floor->productId($product));
            }
        });
        foreach (['blue-chest' => 60, 'handle-bag' => 31, 'amber-chest' => 12, 'star-clutch' => 3] as $product => $daysAgo) {
            $this->floor->onDay($daysAgo, 0.95, fn () => app(WishListService::class)->store($this->customers->get($main), $this->floor->productId($product)));
        }
    }

    /** What the main customer did before the last months. */
    private function planMainCustomersYear(int $main): void
    {
        $this->order($main, ['oval-tray' => 1], ordered: 338, arrived: 335, shipped: 335, delivered: 334, next: function (Cart $order): void {
            $this->floor->onDay(331, 0.8, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('oval-tray'), $this->reviews->scene('main-tray')));
        });
        $this->floor->onDay(301, 0.5, fn () => $this->customers->addAddress($main, ['SY', 'حمص', 'حي الوعر، شارع المدارس', '32000']));
        $this->order($main, ['love-vase' => 1, 'pocket-mirror-star' => 1], ordered: 266, arrived: 263, shipped: 263, delivered: 262, next: function (Cart $order): void {
            $this->floor->onDay(259, 0.7, fn () => $this->reviews->aboutProduct($order, $this->floor->productId('love-vase'), $this->reviews->scene('main-vase')));
        });
        $this->order($main, ['twin-star-box' => 1], ordered: 209, arrived: 206, shipped: 206, delivered: 205, next: function (Cart $order): void {
            $this->floor->onDay(204, 0.2, fn () => $this->returns->request($order, [['arrival_damage', 'وصل والغطاء مخدوش من الزاوية.']]));
            $this->floor->atPlace('salihiyah', 203, 0.6, fn () => $this->returns->visit($order, 'salihiyah', [['accepted_damaged', 'arrival_damage', 'خدش في زاوية الغطاء.']]));
        });
        $this->order($main, ['script-cup' => 2], ordered: 152, arrived: 149, shipped: 149, next: fn (Cart $order) => $this->floor->onDay(148, 0.6, fn () => $this->orders->refuse($order, ShopFloor::ONLINE, false, new Dice('the main customer refuses'))));
        $this->order($main, ['petal-box' => 1, 'script-cup' => 1], ordered: 26, arrived: 24, shipped: 24, delivered: 23, coupon: 'LAYAN15');
    }

    /** A branch that works today has the order in front of it, and talks with the online manager about it. */
    private function orderToday(int $customer): void
    {
        $order = $this->orders->order($this->customers->get($customer), [self::VASES[$this->floor->openOn(0, 'bab-sharqi')] => 1], note: 'هدية، لو سمحتم بلا فاتورة داخل العلبة.');
        $part = $this->orders->parts($order, 'reserved')->first();
        if ($part === null) {
            return;
        }
        $messages = app(OnlineOrderFulfillmentService::class);
        $this->floor->onDay(0, 0.4, fn () => $messages->onlineMessage($order->id, $part->id, $this->floor->onlineManager(), 'الطلب هدية. غلّفوه بعلبة هدايا لو سمحتم.'));
        $this->floor->onDay(0, 0.6, fn () => $messages->sourceMessage($part->store, $part->id, $this->floor->keeperOf($this->floor->placeOf($part->store_id)), 'جاهز، يخرج مع مندوب المساء.'));
    }

    private function planUnfinishedOrders(): void
    {
        $this->order(1, ['hand-mirror' => 1], ordered: 6, arrived: 4, shipped: 4, next: fn (Cart $order) => $this->floor->onDay(2, 0.7, fn () => $this->orders->refuse($order, 'hamidiyah', false, new Dice('refused at the door'), comesBack: false)));
        $this->order(2, ['branch-box' => 1], ordered: 4, next: function (Cart $order): void {
            foreach ($this->orders->parts($order, 'reserved') as $part) {
                $this->floor->atPlace($this->floor->placeOf($part->store_id), 1, 0.4, fn () => $this->orders->reportShortage($part, 'القطعة الأخيرة على الرف عليها أثر لصق، ولا أنصح بإرسالها.'));
            }
        });
        // The first part is with the online store, and the second still at its branch.
        $this->order(5, ['petal-box' => 1, 'branch-box' => 1], ordered: 5, arrived: 1, handedOver: 1);
        $this->order(6, ['handle-bag' => 1], ordered: 4, next: function (Cart $order): void {
            foreach ($this->orders->parts($order, 'reserved') as $part) {
                $this->floor->atPlace($this->floor->placeOf($part->store_id), 1, 0.8, fn () => $this->orders->handOff($part));
            }
        });
    }

    private function planReturns(): void
    {
        $this->order(3, ['oval-tray' => 1], ordered: 5, arrived: 3, shipped: 3, delivered: 1, next: fn (Cart $order) => $this->floor->onDay(1, 0.95, fn () => $this->returns->request($order, [['arrival_damage', 'الشريط المطعّم انفصل من طرف واحد.']])));

        $this->order(4, ['wavy-tray' => 2], ordered: 6, arrived: 4, shipped: 4, delivered: 2, next: function (Cart $order): void {
            $this->floor->onDay(2, 0.9, fn () => $this->returns->request($order, [['store_error', 'طلبت مقاساً آخر.'], ['store_error', null]]));
            $branch = $this->floor->openOn(1, 'salihiyah');
            $this->floor->atPlace($branch, 1, 0.5, fn () => $this->returns->visit($order, $branch, [['accepted_sellable', 'store_error', 'طلبت مقاساً آخر.'], ['promised', 'store_error', 'القطعة الثانية في البيت، يحضرها العميل خلال أيام.']]));
        });

        $this->order(7, ['jewellery-box' => 1], ordered: 5, arrived: 4, shipped: 3, delivered: 2, next: function (Cart $order): void {
            $this->floor->onDay(1, 0.3, fn () => $this->returns->request($order, [['customer_preference', 'أصغر مما توقعت.']]));
            $branch = $this->floor->openOn(0, 'salihiyah');
            $this->floor->atPlace($branch, 0, 0.7, fn () => $this->returns->visit($order, $branch, [['accepted_sellable', 'customer_preference', 'أصغر مما توقعت.']], confirm: false));
        });

        // The online store's payment for this one arrived with a note too few.
        $this->order(1, ['oval-hand-mirror' => 1], ordered: 13, arrived: 10, shipped: 10, delivered: 8, next: function (Cart $order): void {
            $this->floor->onDay(8, 0.95, fn () => $this->returns->request($order, [['customer_preference', 'عندي واحدة تشبهها.']]));
            $this->floor->atPlace('salihiyah', 6, 0.6, fn () => $this->returns->visit($order, 'salihiyah', [['accepted_sellable', 'customer_preference', 'عنده واحدة تشبهها.']]));
            $this->floor->onDay(5, 0.3, fn () => $this->returns->settle('salihiyah', staysShort: true));
        });

        // The branch paid this one back yesterday, and the online store's payment is on its way to it.
        $this->order(9, ['hand-mirror' => 1], ordered: 7, arrived: 5, shipped: 5, delivered: 2, next: function (Cart $order): void {
            $this->floor->onDay(2, 0.95, fn () => $this->returns->request($order, [['arrival_damage', 'وصلت والمرآة مكسورة من الطرف.']]));
            $branch = $this->floor->openOn(1, 'hamidiyah');
            $this->floor->atPlace($branch, 1, 0.6, fn () => $this->returns->visit($order, $branch, [['accepted_damaged', 'arrival_damage', 'المرآة مكسورة من الطرف.']]));
            $this->floor->onDay(0, 0.25, fn () => $this->returns->settle($branch));
        });
    }

    /**
     * An order that goes as far as its days say. Each figure is a number of days ago.
     *
     * @param  array<string, int>  $lines
     * @param  int|null  $handedOver  how many parts leave their branch, all when left out
     * @param  Closure(Cart): void|null  $next  plans what follows, right after the order is placed
     */
    private function order(int $customer, array $lines, int $ordered, ?int $arrived = null, ?int $shipped = null, ?int $delivered = null, ?int $handedOver = null, ?string $coupon = null, ?Closure $next = null): void
    {
        // Before the branch prepares it, and before an order of the same day is cancelled.
        $share = (new Dice("scene of customer {$customer}, {$ordered} days ago"))->share() * 0.35;
        $this->floor->onDay($ordered, $share, function () use ($customer, $lines, $arrived, $shipped, $delivered, $handedOver, $coupon, $next): void {
            $order = $this->orders->order($this->customers->get($customer), $lines, $coupon);
            if ($arrived !== null) {
                foreach ($this->orders->parts($order, 'reserved')->take($handedOver ?? PHP_INT_MAX) as $part) {
                    $this->floor->atPlace($this->floor->placeOf($part->store_id), $arrived + 1, 0.3, fn () => $this->orders->handOff($part));
                    $this->floor->onDay($arrived, 0.02, fn () => $this->orders->receive($order, $part));
                }
            }
            if ($shipped !== null) {
                $this->floor->onDay($shipped, 0.05, fn () => $this->orders->ship($order, $this->customers->livesInDamascus($customer) ? 4 : 9));
            }
            if ($delivered !== null) {
                $this->floor->onDay($delivered, 0.6, fn () => $this->orders->deliver($order));
            }
            if ($next !== null) {
                $next($order);
            }
        });
    }
}
