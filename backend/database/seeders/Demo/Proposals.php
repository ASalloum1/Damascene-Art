<?php

namespace Database\Seeders\Demo;

use App\Services\backoffice\ProductRequestService;
use Carbon\CarbonImmutable;
use Closure;

/** What the branches asked the admin to change in the catalogue, and the new products that did not make it (database/demo/proposals.php). */
final readonly class Proposals
{
    public function __construct(private ShopFloor $floor, private ProductRequestService $requests, private BranchPapers $papers) {}

    public function plan(): void
    {
        $proposals = $this->floor->plan->proposals;
        foreach ($proposals['agreed'] as $change) {
            $card = $this->floor->card($change['product']);
            $asked = $change['asked'] ?? [];
            $this->ask($change, ['type' => 'modification', ...$this->textsOf($card), ...$asked], fn (int $request) => $this->answer($request, $asked === [] ? ['decision' => 'approve'] : ['decision' => 'edit', ...array_intersect_key($card, $asked)]));
        }
        foreach ($proposals['refused'] as $change) {
            $this->ask($change, ['type' => 'modification', ...$this->textsOf($this->floor->card($change['product'])), ...$change['asked']], fn (int $request) => $this->answer($request, ['decision' => 'reject', 'rejection_reason' => $change['reason']]));
        }
        foreach ($proposals['waiting'] as $change) {
            $this->ask($change, ['type' => 'modification', ...$this->textsOf($this->floor->card($change['product'])), ...$change['asked']], fn () => null);
        }
        foreach ($proposals['new'] as $card) {
            $this->ask($card, [
                'type' => 'addition', 'name' => $card['name'], 'details' => $card['details'], 'price' => $card['price'], 'category_id' => $this->floor->categoryId($card['category']), 'quantity' => $card['pieces'],
            ], fn (int $request) => match (true) {
                isset($card['refused']) => $this->answer($request, ['decision' => 'reject', 'rejection_reason' => $card['refused']]),
                isset($card['same_as']) => $this->takeAsKnown($card, $request),
                default => null,
            });
        }
    }

    /**
     * @param  array<string, mixed>  $proposal  an entry of the file
     * @param  array<string, mixed>  $data
     * @param  Closure(int): mixed  $next  plans the answer to the request it gets
     */
    private function ask(array $proposal, array $data, Closure $next): void
    {
        $this->floor->atPlace($proposal['by'], $proposal['days_ago'], 0.55, function () use ($proposal, $data, $next): void {
            $photos = array_merge(...array_map(fn (string $product): array => array_slice($this->floor->photosOf($product), 0, 1), $proposal['photos_of'] ?? []));
            if (isset($proposal['product'])) {
                $data['product_id'] = $this->floor->productId($proposal['product']);
            }
            $next($this->requests->submit($this->floor->keeperOf($proposal['by']), $this->floor->place($proposal['by']), $data, null, $photos)['id']);
        });
    }

    /** @param array<string, mixed> $card a product the shop has already, whose pieces the branch keeps */
    private function takeAsKnown(array $card, int $request): void
    {
        $this->papers->receiveProposed($card['by'], $card, $card['pieces']);
        $this->answer($request, ['decision' => 'link', 'linked_product_id' => $this->floor->productId($card['same_as'])]);
    }

    /**
     * On the next morning in the office.
     *
     * @param  array<string, mixed>  $answer
     */
    private function answer(int $request, array $answer): void
    {
        $this->floor->timeline->at($this->floor->nextTime(ShopFloor::WAREHOUSE, CarbonImmutable::now()->addHours(12), 0.35), fn () => $this->requests->review($this->floor->admin(), $request, $answer));
    }

    /**
     * @param  array<string, mixed>  $card
     * @return array<string, mixed>
     */
    private function textsOf(array $card): array
    {
        return array_intersect_key($card, ['name' => true, 'details' => true, 'price' => true]);
    }
}
