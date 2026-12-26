<?php

namespace Database\Seeders\Demo;

use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\CategoryCreator;
use App\Services\backoffice\ProductRequestService;
use Carbon\CarbonImmutable;
use Closure;
use RuntimeException;

/** The people, places and products of the demo shop, by their names in the plan. */
final class ShopFloor
{
    public const WAREHOUSE = 'warehouse';

    public const ONLINE = 'online';

    /** The accounts the repository's tests use today have this password too. */
    public const PASSWORD = 'password123';

    /** @var array<string, User> */
    private array $people = [];

    /** @var array<string, Store> */
    private array $places = [];

    /** @var array<string, int> */
    public private(set) array $productIds = [];

    private string $passwordHash;

    public function __construct(
        public readonly ShopPlan $plan,
        public readonly ShopCalendar $calendar,
        public readonly Timeline $timeline,
        private readonly ProductPhotos $photos,
    ) {
        // Hashing is slow on purpose, and every account of the demo has the same password.
        $this->passwordHash = bcrypt(self::PASSWORD);
    }

    /** Hires the staff, opens the branches and puts the products in the catalogue and the warehouse. */
    public function open(): void
    {
        $office = app(BackofficeService::class);
        $managers = [];
        foreach ($this->plan->staff as $key => $person) {
            $this->people[$key] = $this->register($person['email'], $person['first_name'], $person['last_name'], '099900010'.count($this->people), $person['type']);
            $managers[$key] = $this->people[$key]->storeManager?->id;
        }
        foreach ($this->plan->branches as $key => $branch) {
            $store = $office->createStore([
                'name' => $branch['name'], 'description' => $branch['description'], 'address' => $branch['address'],
                'phone' => $this->plan->phone, 'landline' => $this->plan->landline, 'manager_id' => $managers[$branch['manager']],
                'visit' => array_intersect_key($branch, array_flip(Store::VISIT_FIELDS)),
            ]);
            $this->places[$key] = Store::query()->findOrFail($store['id']);
        }
        $this->places[self::WAREHOUSE] = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $this->places[self::ONLINE] = Store::query()->where('system_key', 'online-store')->firstOrFail();

        $categories = array_map(fn (array $category): int => app(CategoryCreator::class)->create($category)->id, $this->plan->categories);
        $this->photos->prepare(array_merge(...array_values(array_column($this->plan->products, 'photos'))));
        foreach ($this->plan->products as $key => $product) {
            $added = app(ProductRequestService::class)->directAdd($this->admin(), $this->place(self::WAREHOUSE), [
                'name' => $product['name'], 'name_en' => $product['name_en'],
                'details' => $product['details'], 'details_en' => $product['details_en'],
                'price' => $product['price'], 'category_id' => $categories[$product['category']],
                'quantity' => $this->plan->warehouseStock($key, 0),
            ], $this->photos->uploads($product['photos']));
            $this->productIds[$key] = (int) $added['product']['id'];
            if (isset($product['old_price'])) {
                $office->updateProduct($this->productIds[$key], ['old_price' => $product['old_price']], actor: $this->admin());
            }
        }
    }

    public function register(string $email, string $firstName, string $lastName, string $phone, string $role): User
    {
        $user = app(BackofficeService::class)->createUser([
            'first_name' => $firstName, 'last_name' => $lastName, 'email' => $email, 'phone' => $phone,
            'password' => $this->passwordHash, 'role' => $role,
        ]);

        return User::query()->with(['storeManager', 'customer'])->findOrFail($user['id']);
    }

    public function admin(): User
    {
        return $this->people['admin'];
    }

    public function onlineManager(): User
    {
        return $this->people['online'];
    }

    /** @param string $key a name in the plan's `staff` */
    public function person(string $key): User
    {
        return $this->people[$key];
    }

    /** Who answers for a place: its manager, the online manager, or the admin for the warehouse. */
    public function keeperOf(string $place): User
    {
        return match ($place) {
            self::WAREHOUSE => $this->admin(),
            self::ONLINE => $this->onlineManager(),
            default => $this->people[$this->plan->branches[$place]['manager']],
        };
    }

    public function place(string $key): Store
    {
        return $this->places[$key];
    }

    public function placeOf(int $storeId): string
    {
        foreach ($this->places as $key => $store) {
            if ($store->id === $storeId) {
                return $key;
            }
        }
        throw new RuntimeException("The demo shop has no place with the id {$storeId}.");
    }

    /** @return list<string> */
    public function branches(): array
    {
        return array_keys($this->plan->branches);
    }

    /** @return array{opens: string, closes: string} */
    public function hoursOf(string $place): array
    {
        return array_intersect_key($this->plan->branches[$place] ?? ShopCalendar::OFFICE_HOURS, ShopCalendar::OFFICE_HOURS);
    }

    public function isOpen(string $place, CarbonImmutable $day): bool
    {
        // The office behind the warehouse and the online store rests on Friday.
        return ! in_array($day->dayOfWeek, $this->plan->branches[$place]['off'] ?? [CarbonImmutable::FRIDAY], true);
    }

    /** The day itself, or the first working day of the place after it. */
    public function workingDay(string $place, CarbonImmutable $day): CarbonImmutable
    {
        while (! $this->isOpen($place, $day)) {
            $day = $day->addDay();
        }

        return $day;
    }

    /** The day itself, or the last working day of the place before it. */
    public function workingDayBefore(string $place, CarbonImmutable $day): CarbonImmutable
    {
        while (! $this->isOpen($place, $day)) {
            $day = $day->subDay();
        }

        return $day;
    }

    /** The branch, or the first one that works on this day while it rests. */
    public function openOn(int $daysAgo, string $branch): string
    {
        $day = $this->calendar->daysAgo($daysAgo);

        return array_find([$branch, ...$this->branches()], fn (string $place): bool => $this->isOpen($place, $day)) ?? $branch;
    }

    /** Plans what the office or a customer does on this day. */
    public function onDay(int $daysAgo, float $share, Closure $event): void
    {
        $this->timeline->at($this->calendar->during($this->calendar->daysAgo($daysAgo), $share), $event);
    }

    /** Plans what a place does on this day, or on its last working day before it. */
    public function atPlace(string $place, int $daysAgo, float $share, Closure $event): void
    {
        $day = $this->workingDayBefore($place, $this->calendar->daysAgo($daysAgo));
        $this->timeline->at($this->calendar->during($day, $share, $this->hoursOf($place)), $event);
    }

    /** This part of the place's working day, on the first day it is still to come. */
    public function nextTime(string $place, CarbonImmutable $from, float $share): CarbonImmutable
    {
        $from = $from->setTimezone($this->calendar->now->timezone);
        $day = $this->workingDay($place, $from->startOfDay());
        $moment = $this->calendar->during($day, $share, $this->hoursOf($place));

        return $moment->greaterThan($from) ? $moment : $this->calendar->during($this->workingDay($place, $day->addDay()), $share, $this->hoursOf($place));
    }

    public function productId(string $key): int
    {
        return $this->productIds[$key];
    }

    public function product(string $key): Product
    {
        return Product::query()->findOrFail($this->productIds[$key]);
    }

    /** @return array<string, int> pieces of each product a place can sell or send now */
    public function stock(string $place): array
    {
        $balances = StoreStockBalance::query()->where('store_id', $this->place($place)->id)->get()->keyBy('product_id');

        return array_map(fn (int $id): int => $balances->get($id)?->availableQuantity() ?? 0, $this->productIds);
    }
}
