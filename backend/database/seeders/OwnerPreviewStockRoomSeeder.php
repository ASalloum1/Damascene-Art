<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductRequest;
use App\Models\RestockRequest;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\ProductRequestService;
use App\Services\backoffice\RestockReviewService;
use App\Services\inventory\StockTransferService;
use Carbon\CarbonImmutable;
use Database\Seeders\Concerns\RunsPreviewShop;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * What lies on the shelves and what is on its way, for the owner's previews of stock, transfers and product requests
 * (#404): products that ran out in one place while another has plenty, transfers in every state and requests in every
 * state from both branches and the online store. Both staff E2E stacks run it last, only when OWNER_PREVIEW_SEED=1.
 *
 * Transfers and refill requests go through their services with the clock set back. Written directly are the shelves,
 * two requests that were already decided, and the tidy names of the products that E2E seeders call «… Test …».
 */
class OwnerPreviewStockRoomSeeder extends Seeder
{
    use RunsPreviewShop;

    /** Pieces that can be sold in the warehouse, Downtown, Coast and the online store; null where it was never kept. */
    private const SHELVES = [
        [24, 0, 6, 2], [0, 11, 3, null], [40, 21, 12, 4], [0, 7, 0, 1], [18, 12, 2, null], [3, 4, 14, null],
        [0, 1, 0, null], [30, 18, 9, 5], [12, 5, 1, 2], [0, 0, 0, 0], [16, 10, 8, null], [22, 11, 7, 3],
        [35, 16, 10, 4], [9, 2, 5, null], [0, 13, 4, null], [14, 9, null, null], [26, 15, 11, 6],
    ];

    /** Test name, name, English name, picture of the demo catalog. */
    private const TIDY = [
        ['Mosaic Mirror', 'مرآة بإطار موزاييك', 'Mirror with a mosaic frame', 'wall-hanging'],
        ['Copper Tray', 'صينية نحاس', 'Copper tray', 'copper-tray'],
        ['Stock Transfer Test Tray', 'صينية نحاس منقوشة', 'Engraved copper tray', 'copper-tray'],
        ['Fulfillment Test Bowl', 'وعاء خشب محفور', 'Carved wooden bowl', 'wooden-box'],
        ['E2E Scene Gallery Product', 'لوحة جدارية صغيرة', 'Small wall hanging', 'wall-hanging'],
        ['Delivery Test Lamp', 'مصباح نحاس معلّق', 'Hanging copper lamp', 'damascus-lantern'],
        ['Refusal Test Tray', 'علبة خشب صغيرة', 'Small wooden box', 'wooden-box'],
        ['Refusal Count Bowl', 'علبة سكاكر خشب', 'Wooden sweets box', 'wooden-box'],
        ['Refusal Count Jug', 'إبريق قيشاني', 'Ceramic jug', 'ceramic-vase'],
        ['Online Parcel Vase', 'فازة قيشاني زرقاء', 'Blue ceramic vase', 'ceramic-vase'],
        ['Branch Parcel Bowl', 'زبدية قيشاني', 'Ceramic bowl', 'ceramic-vase'],
        ['Inspected Parcel Plate', 'صحن زينة قيشاني', 'Ceramic plate', 'ceramic-vase'],
    ];

    private Store $warehouse;

    private Store $online;

    private CarbonImmutable $now;

    public function run(): void
    {
        $this->openShop();
        $this->warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $this->online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->now = CarbonImmutable::now();
        $previous = Carbon::getTestNow();
        // Enough to send from; the last step leaves each shelf as SHELVES says.
        $this->fill(60);
        try {
            $this->seedRequests();
            $this->seedTransfers();
        } finally {
            $this->setClock($previous);
        }
        $this->fill(0);
        $this->tidyNames();
        Product::query()->where('name', 'Gift Basket')->update(['status' => 'hidden']);
        $this->command?->info('Owner preview: '.StockTransfer::query()->count().' transfers and '.ProductRequest::query()->count().' requests in every state.');
    }

    private function fill(int $extra): void
    {
        foreach (self::SHELVES as $index => $shelves) {
            foreach ([$this->warehouse, $this->downtown, $this->coast, $this->online] as $place => $store) {
                if ($shelves[$place] === null) {
                    continue;
                }
                $balance = StoreStockBalance::query()->firstOrNew(['product_id' => $this->products[$index]->id, 'store_id' => $store->id]);
                $balance->forceFill(['quantity' => $shelves[$place] + $extra + (int) $balance->reserved_quantity])->save();
            }
        }
    }

    private function seedRequests(): void
    {
        $downtown = $this->downtown->manager->user;
        $coast = $this->coast->manager->user;

        // Came, was counted and is done.
        $done = $this->ask($this->downtown, $downtown, 8 * 24, [2 => 12]);
        $this->count($this->ship($this->allocate($done, 0, $this->warehouse, 12, 8 * 24 - 2), 7 * 24), $downtown, 12, 6 * 24);
        // Nobody could supply it.
        $closed = $this->ask($this->coast, $coast, 9 * 24, [9 => 5]);
        $this->decide($closed, 0, 'closed', 8 * 24, 'توقّف الورشة عن هذا الصندوق حتى الربيع.');
        // On its way to Coast.
        $moving = $this->ask($this->coast, $coast, 4 * 24, [4 => 8]);
        $this->ship($this->allocate($moving, 0, $this->warehouse, 8, 3 * 24), 2 * 24);
        // A part was found at Coast, which has not sent it yet; six are still missing.
        $part = $this->ask($this->downtown, $downtown, 2 * 24 + 5, [5 => 10]);
        $this->allocate($part, 0, $this->coast, 4, 2 * 24);
        // One line waits for the warehouse, the other must be bought.
        $mixed = $this->ask($this->downtown, $downtown, 26, [0 => 6, 9 => 8]);
        $this->allocate($mixed, 0, $this->warehouse, 6, 20);
        $this->decide($mixed, 1, 'awaiting_purchase', 20);
        // Nobody looked at these yet.
        $this->ask($this->online, $this->onlineManager, 7, [16 => 4, 7 => null]);
        $this->ask($this->coast, $coast, 3, [3 => 4, 6 => 2, 1 => null]);

        $requests = app(ProductRequestService::class);
        $this->at(31);
        $requests->submit($downtown, $this->downtown, [
            'type' => 'modification', 'product_id' => $this->products[12]->id, 'name' => $this->products[12]->name, 'details' => 'صندوق من خشب الجوز مطعّم بالصدف الطبيعي.', 'price' => 165,
        ]);
        $this->at(6);
        $requests->submit($coast, $this->coast, ['type' => 'addition', 'product_id' => $this->products[8]->id, 'quantity' => 6]);

        $new = ['name' => 'صندوق خواتم محفور', 'details' => 'صندوق صغير من خشب الجوز، ست خانات مبطّنة بالمخمل.', 'price' => 95, 'image' => $this->photo(33)];
        $this->write($downtown, $this->downtown, 50, ['type' => 'addition', 'status' => 'pending', 'quantity' => 4, 'proposal' => $new]);
        $this->write($coast, $this->coast, 6 * 24, [
            'type' => 'addition', 'status' => 'approved', 'decision' => 'approve', 'quantity' => 5, 'proposal' => ['name' => $this->products[16]->name, 'price' => 110],
            'product_id' => $this->products[16]->id, 'resolved_product_id' => $this->products[16]->id, 'impact_before' => 6, 'impact_after' => 11,
        ], 5 * 24);
        $this->write($downtown, $this->downtown, 12 * 24, [
            'type' => 'modification', 'status' => 'rejected', 'decision' => 'reject', 'product_id' => $this->products[7]->id,
            'proposal' => ['name' => $this->products[7]->name, 'price' => 90], 'rejection_reason' => 'السعر الحالي يغطي كلفة الصدف، ولا نخفّضه قبل الموسم.',
        ], 11 * 24);
    }

    private function seedTransfers(): void
    {
        $downtown = $this->downtown->manager->user;
        $coast = $this->coast->manager->user;
        $transfers = app(StockTransferService::class);

        // Arrived in two counts.
        $arrived = $this->ship($this->send($this->warehouse, $this->coast, 11, 6, 11 * 24), 10 * 24);
        $this->count($arrived, $coast, 4, 9 * 24);
        $this->count($arrived, $coast, 2, 8 * 24);
        // One piece never came; the management closed it as lost.
        $lost = $this->ship($this->send($this->warehouse, $this->coast, 10, 5, 13 * 24), 12 * 24);
        $this->count($lost, $coast, 4, 11 * 24);
        $this->at(9 * 24 + 3);
        $transfers->resolveLost($this->admin, $lost, 1, 'انكسرت على الطريق، ووصلت صورتها من السائق.', (string) Str::uuid());
        $this->at(5 * 24);
        $transfers->cancel($downtown, $this->send($this->downtown, $this->coast, 1, 3, 5 * 24 + 4, $downtown), (string) Str::uuid());

        // Fewer pieces came than were sent: one nobody explained yet, one where the sender found a piece.
        $this->count($this->ship($this->send($this->warehouse, $this->downtown, 7, 10, 4 * 24), 3 * 24 + 6), $downtown, 8, 3 * 24);
        $short = $this->ship($this->send($this->downtown, $this->coast, 16, 6, 5 * 24, $downtown), 4 * 24 + 5, $downtown);
        $this->count($short, $coast, 4, 4 * 24);
        $this->at(28);
        $transfers->reportFound($downtown, $short, 1, (string) Str::uuid());

        // On the road, or still on the sender's shelf.
        $this->ship($this->send($this->coast, $this->downtown, 12, 5, 30, $coast), 25, $coast);
        $this->ship($this->send($this->warehouse, $this->online, 2, 3, 28), 22);
        $this->send($this->downtown, $this->coast, 3, 2, 18, $downtown);
        $this->send($this->online, $this->downtown, 8, 1, 4, $this->onlineManager);
    }

    /** @param array<int, int|null> $lines pieces of each product, by its place in PRODUCTS */
    private function ask(Store $store, User $manager, int $hoursAgo, array $lines): RestockRequest
    {
        $this->at($hoursAgo);
        $asked = app(ProductRequestService::class)->submitRestock($manager, $store, array_map(
            fn (int $index, ?int $quantity): array => ['product_id' => $this->products[$index]->id, 'quantity' => $quantity], array_keys($lines), $lines,
        ));

        return RestockRequest::query()->with('lines')->findOrFail((int) Str::after($asked['id'], 'restock-'));
    }

    private function allocate(RestockRequest $request, int $line, Store $source, int $quantity, int $hoursAgo): int
    {
        $this->at($hoursAgo);

        return app(RestockReviewService::class)->allocate($this->admin, $request->lines[$line]->id, [
            'source_store_id' => $source->id, 'quantity' => $quantity, 'idempotency_key' => (string) Str::uuid(),
        ])['transfer']['id'];
    }

    private function decide(RestockRequest $request, int $line, string $action, int $hoursAgo, ?string $reason = null): void
    {
        $this->at($hoursAgo);
        app(RestockReviewService::class)->transition($this->admin, $request->lines[$line]->id, $action, (string) Str::uuid(), $reason);
    }

    private function send(Store $from, Store $to, int $product, int $quantity, int $hoursAgo, ?User $manager = null): int
    {
        $this->at($hoursAgo);
        $data = ['from_store_id' => $from->id, 'to_store_id' => $to->id, 'product_id' => $this->products[$product]->id, 'quantity' => $quantity];
        $transfers = app(StockTransferService::class);

        return ($manager ? $transfers->createForManager($manager, $data) : $transfers->createForAdmin($this->admin, $data))['id'];
    }

    private function ship(int $transfer, int $hoursAgo, ?User $sender = null): int
    {
        $this->at($hoursAgo);
        app(StockTransferService::class)->ship($sender ?? $this->admin, $transfer, (string) Str::uuid());

        return $transfer;
    }

    private function count(int $transfer, User $receiver, int $quantity, int $hoursAgo): void
    {
        $this->at($hoursAgo);
        app(StockTransferService::class)->receive($receiver, $transfer, $quantity, (string) Str::uuid());
    }

    /** @param array<string, mixed> $row */
    private function write(User $requester, Store $store, int $hoursAgo, array $row, ?int $decidedHoursAgo = null): void
    {
        $this->at($hoursAgo);
        ProductRequest::query()->create([
            'requester_id' => $requester->id, 'requester_name' => trim($requester->first_name.' '.$requester->last_name), 'store_id' => $store->id, ...$row,
            ...($decidedHoursAgo === null ? [] : [
                'reviewer_id' => $this->admin->id, 'reviewer_name' => trim($this->admin->first_name.' '.$this->admin->last_name), 'reviewed_at' => $this->now->subHours($decidedHoursAgo),
            ]),
        ]);
    }

    private function tidyNames(): void
    {
        foreach (self::TIDY as [$test, $name, $english, $picture]) {
            $product = Product::query()->where('name', $test)->first();
            $product?->update(['name' => $name, 'name_en' => $english, 'image' => "/storage/{$picture}.jpg"]);
            ProductImage::query()->where('product_id', $product?->id)->delete();
        }
    }

    private function at(int $hoursAgo): void
    {
        $this->setClock($this->now->subHours($hoursAgo));
    }
}
