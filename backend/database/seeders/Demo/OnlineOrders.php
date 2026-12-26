<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\OrderItemAllocation;
use App\Models\OrderRefusal;
use App\Services\customers\CartService;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProductCartService;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\OrderRefusalService;
use App\Services\online\RefusedParcelService;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;

/** The online store's orders, from the checkout to the customer's door, and what goes wrong on the way. */
final readonly class OnlineOrders
{
    /** Customers order from morning until late in the evening. */
    private const SHOPPING_HOURS = ['opens' => '09:00', 'closes' => '23:30'];

    /** How strong each weekday is online, Sunday first: people shop at the weekend. */
    private const PACE = [0.9, 0.8, 0.9, 1.0, 1.2, 1.7, 1.4];

    /** Nobody takes more pieces of one product, so a product with this many left can still be ordered. */
    private const MOST_PIECES = 3;

    public function __construct(
        private ShopFloor $floor,
        private StockRooms $stockRooms,
        private Customers $customers,
        private Returns $returns,
        private Reviews $reviews,
    ) {}

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        foreach ($calendar->months() as $index => $month) {
            $dice = new Dice("orders {$month->format('Y-m')}");
            $strength = [];
            for ($day = $month; $day->isSameMonth($month); $day = $day->addDay()) {
                $strength[$day->toDateString()] = self::PACE[$day->dayOfWeek] * $dice->between(45, 155);
            }
            for ($order = 0; $order < $this->floor->plan->months[ShopFloor::ONLINE][$index]; $order++) {
                $day = CarbonImmutable::parse($dice->weighted($strength), BusinessDay::timezone());
                $this->floor->timeline->at($calendar->during($day, $dice->share(), self::SHOPPING_HOURS), fn () => $this->somebodyOrders(new Dice("order {$month->format('Y-m')} {$order}")));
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
            $order = $this->order($customer, $lines, $isFirstOrder && $dice->happens(40) ? Coupons::ONLINE : null);
            $this->letItRun($order, $number, $dice);
        });
    }

    /** @return array<string, int> what the customer takes: they look for something else where hardly any piece is left */
    private function choose(Dice $dice): array
    {
        $offered = array_filter($this->floor->plan->products, fn (string $product): bool => ! $this->stockRooms->isEnding($product, now()->toImmutable()), ARRAY_FILTER_USE_KEY);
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
            'address_id' => $customer->addresses()->latest('id')->value('id'), 'payment_method' => 'cash_on_delivery',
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
            $this->floor->timeline->at($this->nextTime($this->sourceOf($part), $this->now(), 0.3 + $dice->share() * 0.4), function () use ($order, $part, $customer, $fate, $dice, $lacking): void {
                if ($lacking && $this->stockRooms->anotherSource($part) !== null) {
                    $this->reportShortage($part, 'القطعة المعروضة فيها خدش، ولا يوجد غيرها على الرف.');
                    $this->floor->timeline->at($this->officeTime($this->now(), 0.7), fn () => $this->replaceOrCancel($order, $part, $customer, $fate, $dice));
                } else {
                    $this->handOver($order, $part, $customer, $fate, $dice);
                }
            });
        }
        if ($parts->isEmpty()) {
            $this->sendToCustomer($order, $customer, $fate, $dice);
        }
    }

    /** The source gives its part to the courier, and the online store has it on its next working day. */
    private function handOver(Cart $order, OrderItemAllocation $part, int $customer, int $fate, Dice $dice): void
    {
        $this->handOff($part);
        $this->floor->timeline->at($this->officeTime($this->now()->addDay()->startOfDay(), 0.1 + $dice->share() * 0.3), function () use ($order, $part, $customer, $fate, $dice): void {
            $this->receive($order, $part);
            $isComplete = ! OrderItemAllocation::query()->whereRelation('productCart', 'cart_id', $order->id)->whereIn('fulfillment_status', ['reserved', 'in_transit', 'shortage'])->exists();
            if ($isComplete) {
                $this->sendToCustomer($order, $customer, $fate, $dice);
            }
        });
    }

    private function replaceOrCancel(Cart $order, OrderItemAllocation $part, int $customer, int $fate, Dice $dice): void
    {
        $source = $this->stockRooms->anotherSource($part);
        if ($source === null) {
            $this->cancel($order);

            return;
        }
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
        $this->floor->timeline->at($shipped, fn () => $this->ship($order, $price));
        $this->floor->timeline->at($this->officeTime($shipped->addDays($days)->startOfDay(), 0.2 + $dice->share() * 0.7), function () use ($order, $customer, $fate, $dice): void {
            $canComeBack = ! $this->customers->isAbroad($customer);
            if ($canComeBack && $fate > 9 && $fate <= 13) {
                $this->refuse($order, $dice->pick([ShopFloor::ONLINE, ...$this->floor->branches()]), $dice->happens(35), $dice);

                return;
            }
            $this->deliver($order);
            if ($canComeBack && $fate > 13 && $fate <= 22) {
                $this->returns->bringBack($order, $dice);
            } else {
                $this->reviews->mayFollow($order, $dice);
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
            'note' => $defect ? 'فتح العميل الطرد ووجد كسراً في الزاوية.' : $dice->pick(['غيّر العميل رأيه عند الباب.', 'لم يكن في البيت أحد يدفع المبلغ.', 'قال إن المقاس لا يناسبه.']),
        ]);
        if ($comesBack) {
            $arrival = $this->nextTime($back, $this->now()->addDays($dice->between(1, 2)), 0.3);
            $this->floor->timeline->at($arrival, fn () => $this->takeParcelBack($order, $back, $defect));
        }
    }

    private function takeParcelBack(Cart $order, string $place, bool $defect): void
    {
        $units = [];
        foreach ($order->productCarts()->orderBy('id')->get() as $line) {
            foreach (range(1, (int) $line->count) as $ordinal) {
                $isBroken = $defect && $units === [];
                $units[] = ['product_cart_id' => $line->id, 'unit_ordinal' => $ordinal, 'condition' => $isBroken ? 'damaged' : 'intact', 'note' => $isBroken ? 'كسر في زاوية الغطاء.' : null];
            }
        }
        $refusal = OrderRefusal::query()->where('cart_id', $order->id)->firstOrFail();
        app(RefusedParcelService::class)->receive($this->floor->place($place), $this->floor->keeperOf($place), $refusal->id, $units, '4.00');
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
