<?php

namespace Database\Seeders\Demo;

use App\Models\Customer;
use App\Services\backoffice\BackofficeService;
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

    /** The film's lists show this one too (#410), so their only order is written: left to chance, some builds would end before they come. */
    public const IN_LISTS = 120;

    /** These put products in their cart in the last days and have not ordered them. */
    private const WITH_OPEN_CART = [50, 54];

    /** These left a full cart behind, one in each part of the year. */
    private const LEFT_THEIR_CART = [130, 137];

    /** These made an account and only looked around. */
    private const WITHOUT_ORDER = [138, 143];

    /** This one asked the admin to close the account. */
    private const LEFT_THE_SHOP = 144;

    /** The numbers before it belong to the staff. */
    private const FIRST_PHONE = 100;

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

    /** @return list<string> the emails of everybody in the file, in its order */
    public static function emails(): array
    {
        return array_map(self::emailOf(...), array_keys(require database_path('demo/customers.php')));
    }

    private static function emailOf(int $number): string
    {
        return 'customer'.($number + 1).'@example.com';
    }

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        $days = $calendar->days();
        $dice = new Dice('people who look around');
        foreach (range(self::MAIN, self::IN_SCENES[1]) as $number) {
            $this->floor->timeline->at($calendar->during($days[$number % 5], $dice->share()), fn () => $this->get($number));
        }
        foreach (range(...self::WITH_OPEN_CART) as $daysAgo => $number) {
            $this->floor->onDay($daysAgo, $dice->share(), fn () => $this->fillCart($number, new Dice("cart {$number}")));
        }
        foreach (range(...self::LEFT_THEIR_CART) as $index => $number) {
            $this->floor->onDay(320 - 40 * $index, $dice->share(), fn () => $this->fillCart($number, new Dice("cart {$number}")));
        }
        foreach (range(...self::WITHOUT_ORDER) as $index => $number) {
            $this->floor->onDay(290 - 55 * $index, $dice->share(), fn () => $this->get($number));
        }
        $this->floor->onDay(200, 0.4, fn () => $this->get(self::LEFT_THE_SHOP));
        $this->floor->onDay(188, 0.6, fn () => app(BackofficeService::class)->updateUserStatus($this->get(self::LEFT_THE_SHOP)->user_id, 'disabled'));
        foreach ($days as $day) {
            // Every few days somebody marks what they like, and now and then a customer moves or sends to their family.
            if ($dice->happens(18)) {
                $this->floor->timeline->at($calendar->during($day, $dice->share(), ShopCalendar::ONLINE_HOURS), fn () => $this->wish($this->somebodyKnown($dice), $dice));
            }
            if ($dice->happens(4)) {
                $this->floor->timeline->at($calendar->during($day, $dice->share(), ShopCalendar::ONLINE_HOURS), fn () => $this->addAddress($this->somebodyKnown($dice), array_slice($dice->pick($this->people), 2)));
            }
        }
    }

    public function isNew(int $number): bool
    {
        return ! isset($this->registered[$number]);
    }

    public function get(int $number): Customer
    {
        if ($this->isNew($number)) {
            [$firstName, $lastName] = $this->people[$number];
            $user = $this->floor->register(self::emailOf($number), $firstName, $lastName, sprintf('0999%06d', self::FIRST_PHONE + $number), 'customers');
            $this->registered[$number] = $user->customer;
            $this->addAddress($number, array_slice($this->people[$number], 2));
        }

        return $this->registered[$number];
    }

    /** Somebody who orders by chance: a new customer while there are some, and more and more a known one. */
    public function somebody(Dice $dice): int
    {
        $known = array_filter($this->whoOrders(), fn (int $number): bool => ! $this->isNew($number));
        $new = array_filter($this->whoOrders(), $this->isNew(...));

        return $new !== [] && (count($known) < self::FEW_KNOWN || $dice->happens(38)) ? reset($new) : $dice->pick($known);
    }

    /** @return list<int> everybody whose orders are left to chance */
    private function whoOrders(): array
    {
        return array_values(array_filter(array_keys($this->people), fn (int $number): bool => $number > self::IN_SCENES[1] && $number !== self::IN_LISTS
            && $number < self::LEFT_THEIR_CART[0] && ($number < self::WITH_OPEN_CART[0] || $number > self::WITH_OPEN_CART[1])));
    }

    private function somebodyKnown(Dice $dice): int
    {
        // On the first days the only ones here are the people of the scenes.
        return $dice->pick(array_filter($this->whoOrders(), fn (int $number): bool => ! $this->isNew($number)) ?: range(...self::IN_SCENES));
    }

    /** @return list<int> the ids of the customers whose orders are written, so that nothing else happens to them */
    public function inScenes(): array
    {
        return array_values(array_map(fn (Customer $customer): int => $customer->id, array_intersect_key($this->registered, array_flip(range(self::MAIN, self::IN_SCENES[1])))));
    }

    public function isAbroad(int $number): bool
    {
        return $this->people[$number][2] !== 'SY';
    }

    public function livesInDamascus(int $number): bool
    {
        return $this->people[$number][3] === 'دمشق';
    }

    /** @param array{string, string, string, string} $address the country, the city, the street and the postal code */
    public function addAddress(int $number, array $address): void
    {
        app(AddressService::class)->store($this->get($number), array_combine(['country', 'city', 'street', 'zip_code'], $address));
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
