<?php

namespace Database\Seeders\Demo;

use App\Models\Customer;
use App\Services\customers\AddressService;
use App\Services\customers\ProductCartService;
use App\Services\customers\WishListService;

/** The invented people of database/demo/customers.php, who register when the story first needs them. */
final class Customers
{
    /** The customer shown at the defense. Only the scenes written for them give them orders. */
    public const MAIN = 0;

    /** The people of the written scenes of the last days, by their place in the file. */
    private const IN_SCENES = [1, 9];

    /** These put products in their cart and have not ordered them. */
    private const WITH_OPEN_CART = [50, 54];

    /** Until this many people have ordered, every order comes from a new one. */
    private const FEW_KNOWN = 8;

    /** @var array<int, Customer> */
    private array $registered = [];

    /** @var list<array{string, string, string, string, string, string}> */
    private readonly array $people;

    public function __construct(private readonly ShopFloor $floor)
    {
        $this->people = require database_path('demo/customers.php');
    }

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        $days = $calendar->days();
        $dice = new Dice('people who look around');
        foreach (range(self::MAIN, self::IN_SCENES[1]) as $number) {
            $this->floor->timeline->at($calendar->during($days[$number % 5], $dice->share()), fn () => $this->get($number));
        }
        foreach (range(...self::WITH_OPEN_CART) as $number) {
            $this->floor->timeline->at($calendar->during($calendar->daysAgo($dice->between(0, 6)), $dice->share()), fn () => $this->fillCart($number, new Dice("cart {$number}")));
        }
        foreach (range(12, 36, 2) as $number) {
            $this->floor->timeline->at($calendar->during($calendar->daysAgo($dice->between(1, 30)), $dice->share()), fn () => $this->wish($number, new Dice("wishes {$number}")));
        }
    }

    public function isNew(int $number): bool
    {
        return ! isset($this->registered[$number]);
    }

    public function get(int $number): Customer
    {
        if ($this->isNew($number)) {
            [$firstName, $lastName, $country, $city, $street, $zipCode] = $this->people[$number];
            $user = $this->floor->register('customer'.($number + 1).'@example.com', $firstName, $lastName, sprintf('09990001%02d', $number), 'customers');
            app(AddressService::class)->store($user->customer, ['country' => $country, 'city' => $city, 'street' => $street, 'zip_code' => $zipCode]);
            $this->registered[$number] = $user->customer;
        }

        return $this->registered[$number];
    }

    /** Somebody who orders by chance: a new customer while there are some, and more and more a known one. */
    public function somebody(Dice $dice): int
    {
        $others = array_values(array_filter(array_keys($this->people), fn (int $number): bool => $number > self::IN_SCENES[1]
            && ($number < self::WITH_OPEN_CART[0] || $number > self::WITH_OPEN_CART[1])));
        $known = array_filter($others, fn (int $number): bool => ! $this->isNew($number));
        $new = array_filter($others, $this->isNew(...));

        return $new !== [] && (count($known) < self::FEW_KNOWN || $dice->happens(45)) ? reset($new) : $dice->pick($known);
    }

    public function isAbroad(int $number): bool
    {
        return $this->people[$number][2] !== 'SY';
    }

    public function livesInDamascus(int $number): bool
    {
        return $this->people[$number][3] === 'دمشق';
    }

    private function fillCart(int $number, Dice $dice): void
    {
        $customer = $this->get($number);
        foreach ($this->someProducts($dice, $dice->between(1, 3)) as $product) {
            app(ProductCartService::class)->store($customer, $this->floor->productId($product));
        }
        $this->wish($number, $dice);
    }

    private function wish(int $number, Dice $dice): void
    {
        foreach ($this->someProducts($dice, $dice->between(1, 4)) as $product) {
            app(WishListService::class)->store($this->get($number), $this->floor->productId($product));
        }
    }

    /** @return list<string> products that stay in the shop */
    private function someProducts(Dice $dice, int $count): array
    {
        $products = array_filter(array_intersect_key($this->floor->plan->products, $this->floor->productIds), fn (array $product): bool => $product['ends'] === null);
        $chosen = [];
        while (count($chosen) < min($count, count($products))) {
            $chosen[] = $dice->weighted(array_map(fn (array $product): int => $product['sells'][ShopFloor::ONLINE], array_diff_key($products, array_flip($chosen))));
        }

        return $chosen;
    }
}
