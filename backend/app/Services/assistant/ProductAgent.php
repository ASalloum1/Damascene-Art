<?php

namespace App\Services\assistant;

use App\Models\Category;
use App\Models\Product;
use App\Services\customers\CategoryService;
use App\Services\customers\CustomerPortalService;
use App\Services\shared\ChatbotService;
use App\Support\StaffText;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;

/**
 * Finds products for a wish (#199). Its model fills in a search, reads what the shop has, may search once more, and
 * chooses up to three by their id. Names, prices and photos come from the database, and whatever is a fact (the
 * cheapest, a budget, a price that is nowhere) is decided and said here. The model's own words stay only over
 * exactly the products that it chose.
 */
final class ProductAgent implements Agent
{
    public const MOST_SHOWN = 3;

    private const MOST_SEARCHES = 2;

    private const LONGEST_REASON = 80;

    /** What the shop's data does not hold. `currency` asks for the budget in dollars and shows nothing. */
    private const NOT_IN_DATA = ['size', 'branch', 'currency'];

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly ProductFinder $finder,
        private readonly CategoryService $categories,
        private readonly CustomerPortalService $shop,
    ) {}

    public function answer(Question $question, string $language): ?Answer
    {
        $categories = $this->categories->all();
        $known = $question->shownBefore;
        $wish = null;
        $found = [];
        $data = [
            'categories' => $categories->map(fn (Category $category): array => $category->only(['id', 'name', 'english_name']))->values()->all(),
            'shown_before' => self::rows($known),
            'searches' => [],
        ];

        while (true) {
            $mustFinish = count($data['searches']) === self::MOST_SEARCHES;
            $step = $this->chatbot->step('products', $question, $language, $data, $mustFinish);
            if ($step !== null && $step['tool'] === 'show_products') {
                return $this->shown($step['arguments'], $known, $wish, $found, $question, $language);
            }
            if ($step === null || $step['tool'] !== 'search_products' || $mustFinish) {
                return null;
            }
            $wish = ProductWish::fromModel($step['arguments'], $categories->modelKeys(), $question->shownLast(), $wish);
            $found = $this->finder->find($wish);
            if ($found === [] && $wish->hasPrice()) {
                return $this->nothingAtThatPrice($wish, $language);
            }
            $data['searches'][] = ['wish' => (object) $step['arguments'], 'found' => self::rows($found)];
            $known = [...$known, ...$found];
        }
    }

    /** No model is asked again: what the shop's lowest or highest price is, is a fact. */
    private function nothingAtThatPrice(ProductWish $wish, string $language): Answer
    {
        $order = $wish->maxPrice === null ? 'dearest' : 'cheapest';
        $last = $this->finder->find($wish->atAnyPrice($order))[0] ?? null;
        if ($last?->price === null) {
            return new Answer(Sentences::say('nothing', $language));
        }
        if ($wish->relative === null && $order === 'cheapest') {
            $category = $language === 'en' ? ($last->categoryEn ?? $last->category) : $last->category;

            return new Answer(Sentences::say('lowest', $language, ['category' => (string) $category, 'price' => StaffText::money($last->price)]));
        }

        return new Answer(Sentences::say("already_$order", $language), $this->cards([$last->id => Sentences::say("reasons.$order", $language)]));
    }

    /**
     * @param  array<string, mixed>  $said  `reply`, `picks`, `ask` and `not_in_data`, as the model wrote them
     * @param  list<FoundProduct>  $known  everything that the model has seen
     * @param  list<FoundProduct>  $found  by the last search
     */
    private function shown(array $said, array $known, ?ProductWish $wish, array $found, Question $question, string $language): Answer
    {
        $missing = in_array($said['not_in_data'] ?? null, self::NOT_IN_DATA, true) ? $said['not_in_data'] : null;
        if ($missing === 'currency') {
            return new Answer(Sentences::say('currency', $language));
        }

        $asked = collect((array) ($said['picks'] ?? []))->filter(fn (mixed $pick): bool => is_array($pick) && is_numeric($pick['id'] ?? null))
            ->mapWithKeys(fn (array $pick): array => [(int) $pick['id'] => is_string($pick['reason'] ?? null) ? trim($pick['reason']) : '']);
        $ask = is_string($said['ask'] ?? null) ? trim($said['ask']) : '';
        $byId = collect($known)->keyBy('id');
        $chosen = $this->chosen($asked, $byId, $wish, $found, $ask !== '');
        if ($invented = $asked->diffKeys($byId)->keys()->all()) {
            Log::notice('ProductAgent::shown left out products that the model was not given.', ['agent' => 'products', 'ids' => $invented]);
        }

        $check = AnswerCheck::aboutProducts($chosen->values()->all(), $question->customerWords(), $known);
        $order = $wish === null || $wish->order === 'best' ? null : $wish->order;
        $reasons = $chosen->map(fn (FoundProduct $product, int $id): string => match (true) {
            $product->budget !== 'within' => Sentences::say("reasons.$product->budget", $language),
            $order !== null && $id === $chosen->keys()->first() => Sentences::say("reasons.$order", $language),
            default => $this->reason($asked[$id] ?? '', $check),
        });

        $reply = is_string($said['reply'] ?? null) ? trim($said['reply']) : '';
        $sentence = match (true) {
            $missing !== null => Sentences::say($missing, $language),
            $chosen->isNotEmpty() && $chosen->doesntContain('budget', 'within') => Sentences::say('outside', $language),
            $order !== null && $chosen->isNotEmpty() => Sentences::say($order, $language),
            $chosen->keys()->all() === $asked->keys()->all() => $this->checked($reply, $check),
            default => '',
        };
        $sentence = $sentence ?: Sentences::say($chosen->isEmpty() ? 'nothing' : 'products', $language);
        $ask = $question->askedLast() ? '' : $this->checked($ask, $check);

        return new Answer(implode("\n\n", array_filter([$sentence, $ask], filled(...))), $this->cards($reasons->all()), $ask !== '');
    }

    /**
     * What stands on the cards: the model's choice, as far as it is one of the shop's products. The cheapest and the
     * dearest are read off the prices, and a question back never stands alone.
     *
     * @param  Collection<int, string>  $asked
     * @param  Collection<int, FoundProduct>  $known
     * @param  list<FoundProduct>  $found
     * @return Collection<int, FoundProduct> by id
     */
    private function chosen(Collection $asked, Collection $known, ?ProductWish $wish, array $found, bool $asksBack): Collection
    {
        $picks = $asked->intersectByKeys($known)->map(fn (string $reason, int $id): FoundProduct => $known[$id])->take(self::MOST_SHOWN);
        if ($wish !== null && $wish->order !== 'best' && $picks->isNotEmpty() && $found !== []) {
            return collect($found)->take($picks->count())->keyBy('id');
        }
        if ($picks->isNotEmpty() || ($asked->isEmpty() && ! $asksBack)) {
            return $picks;
        }
        $shelf = $found === [] && $asksBack ? $this->finder->find(ProductWish::fromModel([], [])) : $found;

        return collect($shelf)->take(self::MOST_SHOWN)->keyBy('id');
    }

    /**
     * @param  array<int, string>  $reasons  by the id of the product
     * @return list<Product>
     */
    private function cards(array $reasons): array
    {
        return $this->shop->productsByIds(array_keys($reasons))
            ->each(fn (Product $product) => $product->setAttribute('reason', $reasons[$product->id]))
            ->all();
    }

    private function checked(string $text, AnswerCheck $check): string
    {
        $kept = $check->keep($text);
        if ($kept !== $text) {
            Log::notice('ProductAgent::checked replaced a text of the model.', ['agent' => 'products']);
        }

        return $kept;
    }

    /** A few words under the name. The price stands beside them, so an amount has no place here. */
    private function reason(string $reason, AnswerCheck $check): string
    {
        $prices = array_filter(Amounts::in($reason), fn (array $amount): bool => $amount['money'] !== null || $amount['price']);

        return mb_strlen($reason) > self::LONGEST_REASON || $prices !== [] ? '' : $this->checked($reason, $check);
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
