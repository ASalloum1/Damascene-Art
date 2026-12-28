<?php

namespace Database\Seeders\Demo;

use App\Services\backoffice\ProductRequestService;
use App\Services\returns\DamagedInventoryService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use Ramsey\Uuid\Uuid;
use Ramsey\Uuid\UuidInterface;

/**
 * The past year of the demo shop, played day by day through the application's own services on an
 * empty database. The same day gives the same shop: only the password hashes differ.
 */
final readonly class ShopStory
{
    public function __construct(private ShopPlan $plan, private ProductPhotos $photos, private AccountNames $names) {}

    public function playUntil(CarbonImmutable $now): void
    {
        $calendar = new ShopCalendar($now);
        $timeline = new Timeline($calendar->now);
        $floor = new ShopFloor($this->plan, $calendar, new Demand($this->plan, $calendar), $timeline, $this->photos, $this->names);
        $stockRooms = new StockRooms($floor);
        $management = new Management($floor, $stockRooms);
        $papers = new BranchPapers($floor, $management);
        $arrivals = new Arrivals($floor, $stockRooms, $papers);
        $occasions = new Occasions;
        $returns = new Returns($floor, $management, $occasions);
        $customers = new Customers($floor);
        $coupons = new Coupons($floor, $customers);
        $reviews = new Reviews($floor);
        $orders = new OnlineOrders($floor, $stockRooms, $customers, $coupons, $management, $returns, $reviews, $occasions);
        $parts = [
            $arrivals,
            $stockRooms,
            new BranchDays($floor, $stockRooms, $returns, $coupons),
            $papers,
            $management,
            new CashCounts($floor),
            new TreasuryEvents($floor, $management),
            $returns,
            $customers,
            $coupons,
            $orders,
            new SpecialRequests($floor, $customers),
            new Conversations($floor, $customers, $occasions),
            new CustomerScenes($floor, $customers, $orders, $returns, $reviews),
            new BranchTransfers($floor, $stockRooms),
            new Proposals($floor, app(ProductRequestService::class), $papers),
            new Damages($floor, app(DamagedInventoryService::class)),
            new BranchScenes($floor, $returns, $management, $papers),
        ];

        // The tables hold a few rows of their own, such as the online store, which open with the shop.
        $timeline->at($calendar->firstDay->setTime(6, 0), fn () => Artisan::call('migrate', ['--force' => true]));
        $timeline->at($calendar->firstDay->setTime(7, 0), function () use ($floor, $arrivals, $stockRooms, $management, $parts): void {
            $floor->open();
            $arrivals->open();
            $stockRooms->fillShelves();
            $management->open();

            foreach ($parts as $part) {
                $part->plan();
            }
        });

        $dice = new Dice('names of files and references');
        Str::createRandomStringsUsing($dice->text(...));
        Str::createUuidsUsing(fn (): UuidInterface => Uuid::fromString($dice->uuid()));
        try {
            $timeline->run();
        } finally {
            Str::createRandomStringsNormally();
            Str::createUuidsNormally();
        }
    }
}
