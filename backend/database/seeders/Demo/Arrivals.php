<?php

namespace Database\Seeders\Demo;

use App\Services\backoffice\ProductRequestService;
use Carbon\CarbonImmutable;

/** How the products came to the shop: most of them on its first day, the others in waves, some of which a branch proposed. */
final readonly class Arrivals
{
    /** What a branch buys of a product before it asks for a card. */
    private const PROPOSED_PIECES = 6;

    public function __construct(private ShopFloor $floor, private StockRooms $stockRooms, private BranchPapers $papers) {}

    public function open(): void
    {
        foreach (array_keys(array_diff_key($this->floor->plan->products, $this->floor->plan->arrivals())) as $product) {
            $this->floor->addProduct($product, $this->floor->demand->warehouseStock($product, 0));
        }
    }

    public function plan(): void
    {
        foreach ($this->floor->plan->waves as $wave) {
            foreach ($wave['products'] as $number => $product) {
                if (isset($wave['asked_by'])) {
                    $this->planProposal($wave['asked_by'], $product, $number, $wave['days_ago']);
                }
            }
            $this->floor->inOffice($wave['days_ago'], 0.2, fn () => $this->receive($wave['products']));
        }
    }

    /** @param list<string> $products */
    private function receive(array $products): void
    {
        foreach ($products as $product) {
            $this->stockRooms->introduce($product);
        }
    }

    /**
     * The manager has the product from a workshop nearby and asks for a card. The admin agrees, writes the
     * English texts, and gives the second one of a wave another price than the manager's.
     */
    private function planProposal(string $branch, string $product, int $number, int $daysAgo): void
    {
        $this->floor->atPlace($branch, $daysAgo + 4, 0.3 + $number / 10, function () use ($branch, $product, $number): void {
            $requests = app(ProductRequestService::class);
            $card = $this->floor->card($product);
            $hasOtherPrice = $number === 1;
            $this->papers->receiveProposed($branch, $this->floor->plan->products[$product], self::PROPOSED_PIECES);
            $request = $requests->submit($this->floor->keeperOf($branch), $this->floor->place($branch), [
                ...$card, 'type' => 'addition', 'quantity' => self::PROPOSED_PIECES, 'price' => $hasOtherPrice ? $card['price'] - 10 : $card['price'],
            ], null, $this->floor->photosOf($product));
            $this->floor->timeline->at($this->floor->nextTime(ShopFloor::WAREHOUSE, CarbonImmutable::now()->addHours(12), 0.4 + $number / 10), function () use ($requests, $request, $product, $card, $hasOtherPrice): void {
                $answer = $requests->review($this->floor->admin(), $request['id'], [
                    'decision' => $hasOtherPrice ? 'edit' : 'approve', ...$this->floor->englishCard($product), ...($hasOtherPrice ? ['price' => $card['price']] : []),
                ]);
                $this->floor->keepProduct($product, (int) $answer['resolved_product']['id']);
            });
        });
    }
}
