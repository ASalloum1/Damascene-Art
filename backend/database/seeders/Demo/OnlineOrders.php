<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\OrderRefusal;
use App\Services\backoffice\ExpensesVendorsService;
use App\Services\customers\CartService;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProductCartService;
use App\Services\inventory\StockTransferService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\OrderRefusalService;
use App\Services\online\RefusedParcelService;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;

/** The online store's orders, from the checkout to the customer's door, and what goes wrong on the way. */
final readonly class OnlineOrders
{
    /** Nobody takes more pieces of one product, so a product with this many left can still be ordered. */
    private const MOST_PIECES = 3;

    /** Of a hundred parts that a branch sends, about how many the online manager writes to it about. */
    private const TALKED_ABOUT = 18;

    /** @var array{before_it_leaves: non-empty-list<array{string, string}>, replaced: string, given_up: string} */
    private array $words;

    public function __construct(
        private ShopFloor $floor,
        private StockRooms $stockRooms,
        private Customers $customers,
        private Coupons $coupons,
        private Management $management,
        private Returns $returns,
        private Reviews $reviews,
        private Occasions $occasions,
    ) {
        $this->words = (require database_path('demo/messages.php'))['parts'];
    }

    public function plan(): void
    {
        foreach ($this->floor->calendar->months() as $index => $month) {
            $moments = $this->floor->demand->moments(ShopFloor::ONLINE, $index, ShopCalendar::ONLINE_HOURS, new Dice("orders {$month->format('Y-m')}"));
            foreach ($moments as $order => $moment) {
                $this->floor->timeline->at($moment, fn () => $this->somebodyOrders(new Dice("order {$month->format('Y-m')} {$order}")));
            }
        }
    }

    private function somebodyOrders(Dice $dice): void
    {
        $number = $this->customers->somebody($dice);
        $isFirstOrder = $this->customers->isNew($number);
        $customer = $this->customers->get($number);
        $lines = $this->choose($dice);
        // The form takes a few minutes, and more for somebody who makes an account first.
        $this->floor->timeline->at($this->now()->addMinutes($dice->between(2, $isFirstOrder ? 20 : 8)), function () use ($customer, $number, $lines, $isFirstOrder, $dice): void {
            $order = $this->order($customer, $lines, $this->coupons->forOrder($number, $isFirstOrder, $dice));
            $this->letItRun($order, $number, $dice);
        });
    }

    /** @return array<string, int> what the customer takes: they look for something else where hardly any piece is left */
    private function choose(Dice $dice): array
    {
        $offered = array_filter($this->floor->productIds, fn (string $product): bool => ! $this->stockRooms->isEnding($product, now()->toImmutable()), ARRAY_FILTER_USE_KEY);
        do {
            $lines = $this->floor->plan->basket(ShopFloor::ONLINE, array_fill_keys(array_keys($offered), self::MOST_PIECES), $dice);
            $scarce = array_filter($this->stockRooms->onlinePieces(array_keys($lines)), fn (int $pieces): bool => $pieces < self::MOST_PIECES);
            $offered = array_diff_key($offered, $scarce);
        } while ($scarce !== []);

        return $lines;
    }

    /** @param array<string, int> $lines */
    public function order(Customer $customer, array $lines, ?string $coupon = null, ?string $note = null): Cart
    {
        foreach ($lines as $product => $count) {
            app(ProductCartService::class)->store($customer, $this->floor->productId($product), $count);
        }
        if ($coupon !== null) {
            app(CartService::class)->applyCoupon($customer, $coupon);
        }
        $user = $customer->user()->firstOrFail();
        $order = app(CustomerPortalService::class)->checkout($customer, [
            'first_name' => $user->first_name, 'last_name' => $user->last_name, 'phone' => $user->phone,
            'address_id' => $customer->addresses()->oldest('id')->value('id'), 'payment_method' => 'cash_on_delivery',
            'language' => 'ar', 'note' => $note,
        ]);

        return Cart::query()->findOrFail($order['id']);
    }

    /** Plans what happens to an order that nobody wrote a scene for. */
    private function letItRun(Cart $order, int $customer, Dice $dice): void
    {
        $fate = $dice->between(1, 100);
        if ($fate <= 5) {
            $this->floor->timeline->at($this->officeTime($this->now(), $dice->share() * 0.3), fn () => $this->cancel($order));

            return;
        }
        $lacking = $fate <= 9;
        $parts = $this->parts($order, 'reserved');
        foreach ($parts as $part) {
            $leaves = $this->nextTime($this->sourceOf($part), $this->now(), 0.3 + $dice->share() * 0.4);
            if (! $lacking && $dice->happens(self::TALKED_ABOUT)) {
                $this->talkAbout($order, $part, $leaves, $dice);
            }
            $this->floor->timeline->at($leaves, function () use ($order, $part, $customer, $fate, $dice, $lacking): void {
                if ($lacking && $this->stockRooms->anotherSource($part) !== null) {
                    $this->reportShortage($part, 'نقشة القطع عندي مختلفة عن صورة الموقع، والأفضل أن تُرسل من مكان آخر.');
                    $this->floor->timeline->at($this->officeTime($this->now(), 0.7), function () use ($order, $part, $customer, $fate, $dice): void {
                        $this->replaceOrCancel($order, $part, $customer, $fate, $dice);
                        $this->takeBack($part);
                    });
                } else {
                    $this->handOver($order, $part, $customer, $fate, $dice);
                }
            });
        }
        if ($parts->isEmpty()) {
            $this->sendToCustomer($order, $customer, $fate, $dice);
        }
    }

    /** The online manager writes to the branch shortly before it sends its part, and the branch answers. */
    private function talkAbout(Cart $order, OrderItemAllocation $part, CarbonImmutable $leaves, Dice $dice): void
    {
        $asked = $leaves->subMinutes(50);
        if ($part->store->kind !== 'physical' || $asked <= $this->now() || ! $this->floor->isOpen(ShopFloor::ONLINE, $leaves->startOfDay())) {
            return;
        }
        $this->floor->timeline->at($asked, function () use ($order, $part, $asked, $dice): void {
            // The customer may have given the order up in between.
            if ($part->refresh()->fulfillment_status === 'reserved') {
                $said = OrderFulfillmentMessage::query()->where('actor_user_id', $this->floor->onlineManager()->id)->count();
                [$question, $answer] = $this->words['before_it_leaves'][$said % count($this->words['before_it_leaves'])];
                $this->write($order, $part, $question);
                $this->floor->timeline->at($asked->addMinutes($dice->between(8, 35)), fn () => $this->answer($part, $answer));
            }
        });
    }

    /** The online manager writes to the place that sends a part of the order. */
    public function write(Cart $order, OrderItemAllocation $part, string $words): void
    {
        app(OnlineOrderFulfillmentService::class)->onlineMessage($order->id, $part->id, $this->floor->onlineManager(), $words);
    }

    public function answer(OrderItemAllocation $part, string $words): void
    {
        app(OnlineOrderFulfillmentService::class)->sourceMessage($part->store, $part->id, $this->floor->keeperOf($this->sourceOf($part)), $words);
    }

    /** The source gives its part to the courier, and the online store has it on its next working day. */
    private function handOver(Cart $order, OrderItemAllocation $part, int $customer, int $fate, Dice $dice): void
    {
        if ($part->refresh()->fulfillment_status !== 'reserved') {
            // The customer gave up the whole order because of another piece.
            return;
        }
        $this->handOff($part);
        $this->floor->timeline->at($this->officeTime($this->now()->addDay()->startOfDay(), 0.1 + $dice->share() * 0.3), function () use ($order, $part, $customer, $fate, $dice): void {
            $this->receive($order, $part);
            $isComplete = ! OrderItemAllocation::query()->whereRelation('productCart', 'cart_id', $order->id)->whereIn('fulfillment_status', ['reserved', 'in_transit', 'shortage'])->exists();
            if ($isComplete) {
                $this->sendToCustomer($order, $customer, $fate, $dice);
            }
        });
    }

    /** The pieces were in the shop all along, and the order has others by now: the branch says so the next day, and the admin puts them back into its stock. */
    private function takeBack(OrderItemAllocation $part): void
    {
        $transfers = app(StockTransferService::class);
        $place = $this->sourceOf($part);
        $record = $part->missingTransfer()->firstOrFail();
        $this->floor->timeline->at($this->nextTime($place, $this->now()->addDay(), 0.5), function () use ($transfers, $place, $record): void {
            $transfers->reportFound($this->floor->keeperOf($place), $record->id, $record->quantity, "demo-found-{$record->id}");
            $this->floor->timeline->at($this->nextTime(ShopFloor::WAREHOUSE, $this->now(), 0.8), fn () => $transfers->resolveFound($this->floor->admin(), $record->id, $record->quantity, "demo-release-{$record->id}"));
        });
    }

    private function replaceOrCancel(Cart $order, OrderItemAllocation $part, int $customer, int $fate, Dice $dice): void
    {
        if ($part->refresh()->fulfillment_status !== 'shortage') {
            return;
        }
        $source = $this->stockRooms->anotherSource($part);
        // Some customers do not want to wait for another piece.
        if ($source === null || $dice->happens(35)) {
            $this->write($order, $part, $this->words['given_up']);
            $this->cancel($order);

            return;
        }
        $this->write($order, $part, $this->words['replaced']);
        $this->replace($order, $part, $source);
        $new = OrderItemAllocation::query()->where('replacement_for_allocation_id', $part->id)->firstOrFail();
        if ($new->fulfillment_status === 'received') {
            $this->sendToCustomer($order, $customer, $fate, $dice);
        } else {
            $this->floor->timeline->at($this->nextTime($this->sourceOf($new), $this->now(), 0.6), fn () => $this->handOver($order, $new, $customer, $fate, $dice));
        }
    }

    private function sendToCustomer(Cart $order, int $customer, int $fate, Dice $dice): void
    {
        [$price, $days] = match (true) {
            $this->customers->isAbroad($customer) => [$dice->between(38, 65), $dice->between(7, 12)],
            $this->customers->livesInDamascus($customer) => [$dice->between(3, 5), $dice->between(1, 2)],
            default => [$dice->between(6, 11), $dice->between(2, 4)],
        };
        $shipped = $this->officeTime($this->now(), 0.75 + $dice->share() * 0.2);
        $arrives = $this->officeTime($shipped->addDays($days)->startOfDay(), 0.2 + $dice->share() * 0.7);
        $canComeBack = ! $this->customers->isAbroad($customer);
        $this->floor->timeline->at($shipped, function () use ($order, $price, $arrives, $canComeBack, $fate): void {
            $this->ship($order, $price);
            if ($canComeBack && $fate > 22) {
                $this->occasions->tell(Occasions::SHIPPED, $order, $arrives);
            }
        });
        $this->floor->timeline->at($arrives, function () use ($order, $canComeBack, $fate, $dice): void {
            if ($canComeBack && $fate > 9 && $fate <= 13) {
                $this->refuse($order, $dice->pick([ShopFloor::ONLINE, ...$this->floor->branchesSelling($order)]), $dice->happens(35), $dice);

                return;
            }
            $this->deliver($order);
            if ($canComeBack && $fate > 13 && $fate <= 22) {
                $this->returns->bringBack($order, $dice);
            } else {
                $this->reviews->mayFollow($order, $dice);
                $this->occasions->tell(Occasions::DELIVERED, $order, $this->now());
            }
        });
    }

    public function handOff(OrderItemAllocation $part): void
    {
        app(OnlineOrderFulfillmentService::class)->handoff($part->store, $part->id, $this->floor->keeperOf($this->sourceOf($part)));
    }

    public function receive(Cart $order, OrderItemAllocation $part): void
    {
        app(OnlineOrderFulfillmentService::class)->receive($order->id, $part->id, $this->floor->onlineManager());
    }

    public function ship(Cart $order, float $price): void
    {
        app(OnlineOrderFulfillmentService::class)->shipOrder($order->id, $this->floor->onlineManager(), $price);
    }

    public function deliver(Cart $order): void
    {
        app(OnlineOrderFulfillmentService::class)->deliverOrder($order->id, $this->floor->onlineManager());
    }

    public function cancel(Cart $order): void
    {
        app(OnlineOrderFulfillmentService::class)->cancelOrder($order->id, $this->floor->onlineManager());
    }

    public function reportShortage(OrderItemAllocation $part, string $note): void
    {
        app(OnlineOrderFulfillmentService::class)->reportShortage($part->store, $part->id, $this->floor->keeperOf($this->sourceOf($part)), $note);
    }

    public function replace(Cart $order, OrderItemAllocation $part, int $newSourceId): void
    {
        app(OnlineOrderFulfillmentService::class)->replaceShortage($order->id, $part->id, $newSourceId, $this->floor->onlineManager());
    }

    private function sourceOf(OrderItemAllocation $part): string
    {
        return $this->floor->placeOf($part->store_id);
    }

    /** The customer does not take the parcel at the door, and the courier brings it back to a branch or the online store. */
    public function refuse(Cart $order, string $back, bool $defect, Dice $dice, bool $comesBack = true): void
    {
        app(OrderRefusalService::class)->refuse($order->id, $this->floor->onlineManager(), [
            'reason' => $defect ? 'defect' : 'no_defect', 'destination_store_id' => $this->floor->place($back)->id,
            'note' => $defect ? 'فتح العميل الطرد ووجد قطعة متضررة.' : $dice->pick(['غيّر العميل رأيه عند الباب.', 'لم يكن في البيت أحد يدفع المبلغ.', 'قال إن المقاس لا يناسبه.']),
        ]);
        if ($comesBack) {
            $arrival = $this->nextTime($back, $this->now()->addDays($dice->between(1, 2)), 0.3);
            $this->floor->timeline->at($arrival, fn () => $this->takeParcelBack($order, $back, $defect, $dice));
        }
    }

    private function takeParcelBack(Cart $order, string $place, bool $defect, Dice $dice): void
    {
        $pieces = [];
        foreach ($order->productCarts()->orderBy('id')->get() as $line) {
            foreach (range(1, (int) $line->count) as $ordinal) {
                $pieces[] = ['product_cart_id' => $line->id, 'unit_ordinal' => $ordinal, 'condition' => 'intact', 'note' => null];
            }
        }
        if ($defect) {
            $pieces[0] = [...$pieces[0], 'condition' => 'damaged', 'note' => $dice->pick($this->floor->plan->mishapsOf($this->floor->productsOf($order)[0])['arrived'])];
        }
        if (count($pieces) > 1 && $dice->happens(30)) {
            $pieces[1] = [...$pieces[1], 'condition' => 'missing', 'note' => 'وصل الطرد مفتوحاً، وهذه القطعة ليست فيه.'];
        }
        $parcel = OrderRefusal::query()->where('cart_id', $order->id)->firstOrFail();
        $paid = $dice->between(3, 6);
        $this->management->cover($place, $paid * 2 * 100, 'لأجرة مندوب التوصيل.');
        app(RefusedParcelService::class)->receive($this->floor->place($place), $this->floor->keeperOf($place), $parcel->id, $pieces, "{$paid}.00");
        if ($dice->happens(25)) {
            $this->floor->timeline->at($this->officeTime($this->now()->addHours(4), 0.35), fn () => app(ExpensesVendorsService::class)->correctCourierPayment($parcel->fresh(), $this->floor->admin(), [
                'amount' => (string) ($paid + 2), 'reason' => 'أخذ المندوب أجرة الذهاب والعودة، والوصل عندي.',
            ]));
        }
    }

    /** @return Collection<int, OrderItemAllocation> */
    public function parts(Cart $order, string $status): Collection
    {
        return OrderItemAllocation::query()->with('store')->whereRelation('productCart', 'cart_id', $order->id)
            ->where('fulfillment_status', $status)->orderBy('id')->get();
    }

    private function officeTime(CarbonImmutable $from, float $share): CarbonImmutable
    {
        return $this->nextTime(ShopFloor::ONLINE, $from, $share);
    }

    private function nextTime(string $place, CarbonImmutable $from, float $share): CarbonImmutable
    {
        return $this->floor->nextTime($place, $from, $share);
    }

    private function now(): CarbonImmutable
    {
        return CarbonImmutable::now(BusinessDay::timezone());
    }
}
