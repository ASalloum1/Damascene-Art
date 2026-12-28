<?php

namespace App\Services\assistant;

use App\Models\Category;
use App\Models\Product;
use App\Services\customers\CategoryService;
use App\Services\customers\CustomerPortalService;
use App\Services\shared\ChatbotService;
use App\Support\Storefront;

/**
 * Finds products for a wish (#199). Its model fills in a search, reads what the shop has, may search once more, and
 * chooses up to three by their id. Names, prices and photos come from the database and never from the model.
 */
final class ProductAgent implements Agent
{
    public const MOST_SHOWN = 3;

    private const MOST_SEARCHES = 2;

    /** What stays for the ordinary answer when this agent fails. */
    private const SECONDS_LEFT_OVER = 12;

    private const LONGEST_REASON = 80;

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly ProductFinder $finder,
        private readonly CategoryService $categories,
        private readonly CustomerPortalService $shop,
    ) {}

    public function answer(Question $question, string $language): ?Answer
    {
        $categories = $this->categories->all();
        $known = $this->finder->byIds($question->shownIds());
        $data = [
            'categories' => $categories->map(fn (Category $category): array => $category->only(['id', 'name', 'english_name']))->values()->all(),
            'shown_before' => self::rows($known),
            'searches' => [],
        ];

        while (true) {
            $mustFinish = count($data['searches']) === self::MOST_SEARCHES;
            $step = $this->chatbot->step('products', $question, $language, $data, $mustFinish, $question->secondsLeft() - self::SECONDS_LEFT_OVER);
            if ($step !== null && $step['tool'] === 'show_products') {
                return $this->shown($step['arguments'], $known, $question, $language);
            }
            if ($step === null || $step['tool'] !== 'search_products' || $mustFinish) {
                return null;
            }
            $found = $this->finder->find(ProductWish::fromModel($step['arguments'], $categories->modelKeys()));
            $data['searches'][] = ['wish' => (object) $step['arguments'], 'found' => self::rows($found)];
            $known = [...$known, ...$found];
        }
    }

    /**
     * @param  array<string, mixed>  $said  `reply` and `picks`, as the model wrote them
     * @param  list<FoundProduct>  $known  everything that the model has seen
     */
    private function shown(array $said, array $known, Question $question, string $language): Answer
    {
        $known = collect($known)->keyBy('id');
        $asked = collect((array) ($said['picks'] ?? []))->filter(fn (mixed $pick): bool => is_array($pick) && is_numeric($pick['id'] ?? null));
        $picks = $asked->unique(fn (array $pick): int => (int) $pick['id'])->filter(fn (array $pick): bool => $known->has((int) $pick['id']))->take(self::MOST_SHOWN);
        $reasons = $picks->mapWithKeys(fn (array $pick): array => [(int) $pick['id'] => $pick['reason'] ?? '']);
        $products = $this->shop->productsByIds($reasons->keys()->all());

        $chosen = array_values($known->only($products->modelKeys())->all());
        $check = AnswerCheck::aboutProducts($chosen, $question->customerWords(), $known->values()->all());
        $products->each(fn (Product $product) => $product->setAttribute('reason', $this->reason($reasons[$product->id], $check)));

        // A sentence about three products does not stand over two.
        $text = $products->count() === $asked->count() ? $check->keep(is_string($said['reply'] ?? null) ? $said['reply'] : '') : '';
        if ($text === '') {
            $text = trans($products->isEmpty() ? 'assistant.nothing' : 'assistant.products', ['shop' => Storefront::url('shop')], $language);
        }

        return new Answer($text, $products->values()->all());
    }

    /** A few words under the name. The price stands beside them, so an amount has no place here. */
    private function reason(mixed $reason, AnswerCheck $check): string
    {
        $reason = is_string($reason) ? trim($reason) : '';

        $prices = array_filter(Amounts::in($reason), fn (array $amount): bool => $amount['money'] !== null || $amount['price']);

        return mb_strlen($reason) > self::LONGEST_REASON || $prices !== [] ? '' : $check->keep($reason);
    }

    /**
     * @param  list<FoundProduct>  $products
     * @return list<array<string, mixed>>
     */
    private static function rows(array $products): array
    {
        return array_map(fn (FoundProduct $product): array => $product->forModel(), $products);
    }
}
