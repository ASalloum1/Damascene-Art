<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\CategoryCreator;
use App\Services\backoffice\ProductRequestService;
use App\Services\treasury\FinancialReportService;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Http\UploadedFile;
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

    /** @var array<string, int> the products that are in the shop by now */
    public private(set) array $productIds = [];

    /** @var array<string, int> */
    private array $categoryIds = [];

    private string $passwordHash;

    public function __construct(
        public readonly ShopPlan $plan,
        public readonly ShopCalendar $calendar,
        public readonly Demand $demand,
        public readonly Timeline $timeline,
        private readonly ProductPhotos $photos,
        private readonly AccountNames $names,
    ) {
        // Hashing is slow on purpose, and every account of the demo has the same password.
        $this->passwordHash = bcrypt(self::PASSWORD);
    }

    /** Hires the staff and opens the branches and the categories. */
    public function open(): void
    {
        $office = app(BackofficeService::class);
        $managers = [];
        foreach ($this->plan->staff as $key => $person) {
            $this->people[$key] = $this->register($person['email'], $person['first_name'], $person['last_name'], sprintf('09990000%02d', count($this->people) + 1), $person['type']);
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

        $this->categoryIds = array_map(fn (array $category): int => app(CategoryCreator::class)->create($category)->id, $this->plan->categories);
        $this->photos->prepare(array_merge(...array_values(array_column($this->plan->products, 'photos'))));
    }

    /** The admin puts a new product in the catalogue, with its first pieces in the warehouse. */
    public function addProduct(string $key, int $quantity): void
    {
        $added = app(ProductRequestService::class)->directAdd($this->admin(), $this->place(self::WAREHOUSE), [
            ...$this->card($key), ...$this->plan->firstCard($key), ...$this->englishCard($key), 'quantity' => $quantity,
        ], $this->photosOf($key));
        $this->keepProduct($key, (int) $added['product']['id']);
    }

    public function categoryId(string $key): int
    {
        return $this->categoryIds[$key];
    }

    /** @return array<string, mixed> what the forms of the staff ask about a product */
    public function card(string $key): array
    {
        $product = $this->plan->products[$key];

        return ['name' => $product['name'], 'details' => $product['details'], 'price' => $product['price'], 'category_id' => $this->categoryIds[$product['category']]];
    }

    /** @return array{name_en: string, details_en: string} */
    public function englishCard(string $key): array
    {
        return array_intersect_key($this->plan->products[$key], ['name_en' => true, 'details_en' => true]);
    }

    /** @return list<UploadedFile> */
    public function photosOf(string $key): array
    {
        return $this->photos->uploads($this->plan->products[$key]['photos']);
    }

    /** The first photo of the product, as somebody sends it in a message. */
    public function photoToSend(string $key): UploadedFile
    {
        return new UploadedFile($this->photosOf($key)[0]->getPathname(), "{$key}.jpg", 'image/jpeg', test: true);
    }

    /** From now on the product can be sold. */
    public function keepProduct(string $key, int $id): void
    {
        $this->productIds[$key] = $id;
        if (isset($this->plan->products[$key]['old_price'])) {
            app(BackofficeService::class)->updateProduct($id, ['old_price' => $this->plan->products[$key]['old_price']], actor: $this->admin());
        }
    }

    /** Whether the product has come to the shop yet. */
    public function has(string $product): bool
    {
        return isset($this->productIds[$product]);
    }

    public function register(string $email, string $firstName, string $lastName, string $phone, string $role): User
    {
        [$firstName, $lastName] = $this->names->of($email, $firstName, $lastName);
        $user = app(BackofficeService::class)->createUser([
            'first_name' => $firstName, 'last_name' => $lastName, 'email' => $email, 'phone' => $phone,
            'password' => $this->passwordHash, 'role' => $role,
        ]);

        return User::query()->with(['storeManager', 'customer'])->findOrFail($user['id']);
    }

    /** The words of a text of database/demo, where `:name` is the first name of the person they are written to or about. */
    public function wordsFor(User $person, string $words): string
    {
        return str_replace(':name', $person->first_name, $words);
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

    /** Where somebody of the staff works. */
    public function workplaceOf(string $person): string
    {
        return match ($person) {
            'admin' => self::WAREHOUSE,
            'online' => self::ONLINE,
            default => array_find_key($this->plan->branches, fn (array $branch): bool => $branch['manager'] === $person) ?? throw new RuntimeException("The demo shop has no branch of {$person}."),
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

    /** @return non-empty-list<string> the products of an order, as the customer put them in the cart */
    public function productsOf(Cart $order): array
    {
        return array_map(fn (int $id): string => array_search($id, $this->productIds, true), $order->productCarts()->orderBy('id')->pluck('product_id')->all());
    }

    /** @return list<string> the branches that sell every product of the order */
    public function branchesSelling(Cart $order): array
    {
        $products = $this->productsOf($order);

        return array_values(array_filter($this->branches(), fn (string $branch): bool => array_all($products, fn (string $product): bool => $this->plan->isSoldAt($product, $branch))));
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

    /** Plans what a customer does on this day. */
    public function onDay(int $daysAgo, float $share, Closure $event): void
    {
        $this->timeline->at($this->calendar->during($this->calendar->daysAgo($daysAgo), $share), $event);
    }

    /** Plans what a place does on this day, or on its last working day before it. */
    public function atPlace(string $place, int $daysAgo, float $share, Closure $event): void
    {
        $this->at($place, $this->workingDayBefore($place, $this->calendar->daysAgo($daysAgo)), $share, $event);
    }

    /** Plans what the admin does on this day, or on the last one before it that the office is open. */
    public function inOffice(int $daysAgo, float $share, Closure $event): void
    {
        $this->atPlace(self::WAREHOUSE, $daysAgo, $share, $event);
    }

    /** Plans something for this part of the place's working hours on a day. */
    public function at(string $place, CarbonImmutable $day, float $share, Closure $event): void
    {
        $this->timeline->at($this->moment($place, $day, $share), $event);
    }

    /** This part of the place's working hours on a day. */
    public function moment(string $place, CarbonImmutable $day, float $share): CarbonImmutable
    {
        return $this->calendar->during($day, $share, $this->hoursOf($place));
    }

    /** This part of the place's working day, on the first day it is still to come. */
    public function nextTime(string $place, CarbonImmutable $from, float $share): CarbonImmutable
    {
        $from = $from->setTimezone($this->calendar->now->timezone);
        $day = $this->workingDay($place, $from->startOfDay());
        $moment = $this->moment($place, $day, $share);

        return $moment->greaterThan($from) ? $moment : $this->moment($place, $this->workingDay($place, $day->addDay()), $share);
    }

    public function productId(string $key): int
    {
        return $this->productIds[$key];
    }

    /** @return array<string, int> pieces of each product a place can sell or send now */
    public function stock(string $place): array
    {
        $balances = StoreStockBalance::query()->where('store_id', $this->place($place)->id)->get()->keyBy('product_id');

        return array_map(fn (int $id): int => $balances->get($id)?->availableQuantity() ?? 0, $this->productIds);
    }

    /** What the place's cash drawer holds now, in cents. */
    public function cash(string $place): int
    {
        return app(FinancialReportService::class)->balanceCentsForStore($this->place($place)->id);
    }
}
