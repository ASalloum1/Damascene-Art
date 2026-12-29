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

    /** Whose lowest price is told when nothing fits the budget: «طاولة» is a table and a backgammon set. */
    private const MOST_CATEGORIES = 2;

    /** What the shop's data does not hold. `currency` asks for the budget in dollars and shows nothing. */
    private const NOT_IN_DATA = ['size', 'branch', 'currency', 'wood'];

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly ProductFinder $finder,
        private readonly CategoryService $categories,
        private readonly CustomerPortalService $shop,
    ) {}

    public function answer(Question $question, string $language, array $details = []): ?Answer
    {
        $categories = $this->categories->all();
        $known = $question->page === null || in_array($question->page->id, array_column($question->shownBefore, 'id'), true)
            ? $question->shownBefore : [...$question->shownBefore, $question->page];
        $wish = null;
        $found = [];
        $data = [
            'categories' => $categories->map(fn (Category $category): array => $category->only(['id', 'name', 'english_name']))->values()->all(),
            'shown_before' => self::rows($known),
            'open_product' => $question->page?->id,
            'searches' => [],
        ];

        while (true) {
            $mustFinish = count($data['searches']) === self::MOST_SEARCHES || ($wish?->byUse && $found !== []);
            $step = $this->chatbot->step('products', $question, $language, $data, $mustFinish);
            if ($step !== null && $step['tool'] === 'show_products') {
                return $this->shown($step['arguments'], $known, $wish, $found, $question, $language);
            }
            if ($step === null || $step['tool'] !== 'search_products' || $mustFinish) {
                return null;
            }
            $wish = ProductWish::fromModel($step['arguments'], $categories->modelKeys(), $question->meantByCheaper(), $wish);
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
        $others = $this->finder->find($wish->atAnyPrice($order));
        $last = $others[0] ?? null;
        $isMeant = $last !== null && ($last->matched || $wish->categoryIds !== [] || $wish->relative !== null);
        if ($last?->price === null || ! $isMeant) {
            return new Answer(Sentences::say('nothing', $language), weak: true);
        }
        if ($wish->relative !== null || $order === 'dearest') {
            return new Answer(Sentences::say("already_$order", $language), $this->cards([$last->id => Sentences::say("reasons.$order", $language)]));
        }

        $lowest = collect($others)->pluck('categoryId')->filter()->unique()->take(self::MOST_CATEGORIES)
            ->map(fn (int $category): FoundProduct => $this->finder->find(ProductWish::cheapestOf($category))[0]);

        return new Answer($lowest->isEmpty() ? Sentences::say('nothing', $language) : Sentences::lowest($lowest->all(), $language), weak: $lowest->isEmpty());
    }

    /**
     * @param  array<string, mixed>  $said  `reply`, `picks`, `ask`, `customer_price` and `not_in_data`, as the model wrote them
     * @param  list<FoundProduct>  $known  everything that the model has seen
     * @param  list<FoundProduct>  $found  by the last search
     */
    private function shown(array $said, array $known, ?ProductWish $wish, array $found, Question $question, string $language): Answer
    {
        $missing = in_array($said['not_in_data'] ?? null, self::NOT_IN_DATA, true) ? $said['not_in_data'] : null;
        if ($missing === 'currency') {
            return new Answer(Sentences::say('currency', $language), asked: true);
        }
        $picked = collect((array) ($said['picks'] ?? []))->filter(fn (mixed $pick): bool => is_array($pick) && is_numeric($pick['id'] ?? null))
            ->mapWithKeys(fn (array $pick): array => [(int) $pick['id'] => is_string($pick['reason'] ?? null) ? trim($pick['reason']) : '']);
        $ask = is_string($said['ask'] ?? null) ? trim($said['ask']) : '';
        // A product shown before is measured against the budget named now. «A little cheaper» is no budget.
        $budget = $wish?->relative === null ? $wish : null;
        $byId = collect($known)->keyBy('id')->map(fn (FoundProduct $product): FoundProduct => $budget === null ? $product : $product->with(['budget' => $budget->placeOf($product->price)]));
        $chosen = $this->chosen($picked, $byId, $wish, $found, $ask !== '');
        if ($invented = $picked->diffKeys($byId)->keys()->all()) {
            Log::notice('ProductAgent::shown left out products that the model was not given.', ['agent' => 'products', 'ids' => $invented]);
        }

        $asked = OwnerFacts::asked($question);
        $woodsAsked = OwnerFacts::woodsIn($question->message);
        // The text of each product names its wood. To «خشب بلوط؟» about a walnut box no model may say yes.
        $namesItsWood = $chosen->isNotEmpty() && $chosen->every(function (FoundProduct $product) use ($woodsAsked): bool {
            $woods = OwnerFacts::woodsIn("$product->name\n$product->details\n$product->detailsEn");

            return $woods !== [] && array_diff($woodsAsked, $woods) === [];
        });
        $unknown = array_unique([...array_diff($asked, $namesItsWood ? ['wood'] : []), ...array_filter([$missing])]);
        $checkOf = fn (Collection $shown): AnswerCheck => AnswerCheck::aboutProducts($shown->values()->all(), $question->customerWords(), $known,
            withinBudget: $budget?->maxPrice !== null && $shown->every(fn (FoundProduct $product): bool => $product->budget === 'within'), asked: $unknown);
        $check = $checkOf($chosen);
        $order = $wish === null || $wish->order === 'best' ? null : $wish->order;
        $reasons = $chosen->map(fn (FoundProduct $product, int $id): string => match (true) {
            $product->budget !== 'within' => Sentences::say("reasons.$product->budget", $language),
            $order !== null && $id === $chosen->keys()->first() => Sentences::say("reasons.$order", $language),
            // What is true of one card is not true of the next.
            default => $this->reason($picked[$id] ?? '', $checkOf(collect([$product]))),
        });

        $reply = is_string($said['reply'] ?? null) ? trim($said['reply']) : '';
        $verdict = self::verdict($said['customer_price'] ?? null, $chosen, $wish, $question, $language);
        $sentence = match (true) {
            $unknown !== [] => implode("\n\n", array_filter([$verdict, ...array_map(fn (string $fact): string => Sentences::say($fact, $language), $unknown)], filled(...))),
            $verdict !== '' => $verdict,
            $chosen->isNotEmpty() && $chosen->doesntContain('budget', 'within') => Sentences::say('outside', $language),
            $order !== null && $chosen->isNotEmpty() => Sentences::say($order, $language),
            $chosen->keys()->all() === $picked->keys()->all() => $this->checked($reply, $check),
            default => '',
        };
        $sentence = $sentence ?: Sentences::say(match (true) {
            $chosen->isEmpty() => 'nothing',
            $wish?->relative !== null && $chosen->diffKeys(collect($found)->keyBy('id'))->isEmpty() => $wish->relative,
            default => 'products',
        }, $language);
        $ask = $question->askedLast() ? '' : $this->checked($ask, $check);

        return new Answer(implode("\n\n", array_filter([$sentence, $ask], filled(...))), $this->cards($reasons->all()), $ask !== '', weak: $chosen->isEmpty() && $ask === '', settled: $asked);
    }

    /**
     * «سعره 40 دولار، مو؟» is answered by the shop's price. The model only copies the number that the customer believes,
     * and one that they did not write counts for nothing. Without it, or in another money whose rate nobody here knows,
     * the price is said without a yes or a no.
     *
     * @param  Collection<int, FoundProduct>  $chosen
     */
    private static function verdict(mixed $believed, Collection $chosen, ?ProductWish $wish, Question $question, string $language): string
    {
        $product = $chosen->first();
        $prices = array_filter(Amounts::in($question->message), fn (array $amount): bool => $amount['money'] !== null || (! $amount['counted'] && ($amount['price'] || (is_numeric($believed) && $amount['value'] === (float) $believed))));
        $isTheirs = is_numeric($believed) && array_any($prices, fn (array $amount): bool => $amount['money'] !== 'other' && $amount['value'] === (float) $believed);
        if ($product === null || $prices === [] || (! $isTheirs && ($chosen->count() > 1 || $wish?->hasPrice()))) {
            return '';
        }

        return Sentences::say('price.'.match (true) {
            $product->price === null => 'none',
            ! $isTheirs => 'is',
            $product->price === (float) $believed => 'right',
            default => 'wrong',
        }, $language, ['name' => $language === 'en' ? ($product->englishName ?? $product->name) : $product->name, 'price' => StaffText::money((float) $product->price)]);
    }

    /**
     * What stands on the cards: the model's choice, as far as it is one of the shop's products. The cheapest and the
     * dearest are read off the prices. What the shop has is shown, also when the model picks none of it or only asks back.
     *
     * @param  Collection<int, string>  $picked
     * @param  Collection<int, FoundProduct>  $known
     * @param  list<FoundProduct>  $found
     * @return Collection<int, FoundProduct> by id
     */
    private function chosen(Collection $picked, Collection $known, ?ProductWish $wish, array $found, bool $asksBack): Collection
    {
        if ($wish?->byUse) {
            // Neither a previous answer nor an open page can replace what serves this use.
            $known = collect($found)->keyBy('id');
            if ($known->isEmpty()) {
                return $known;
            }
        }
        $picks = $picked->intersectByKeys($known)->map(fn (string $reason, int $id): FoundProduct => $known[$id])->take(self::MOST_SHOWN);
        if ($wish !== null && $wish->order !== 'best' && $picks->isNotEmpty() && $found !== []) {
            return collect($found)->take($picks->count())->keyBy('id');
        }
        if ($wish?->byUse && $picks->isNotEmpty()) {
            // Keep the model's order within a category, and the shop's budget and category order between them.
            $picks = $picks->sortBy($wish->rankForUse(...));
            if ($wish->rankForUse($found[0]) < $wish->rankForUse($picks->first())) {
                $picks->prepend($found[0], $found[0]->id);
            }

            return $picks->take(self::MOST_SHOWN);
        }
        if ($picks->isNotEmpty()) {
            return $picks;
        }
        $shelf = match (true) {
            $asksBack && $found === [] => $this->finder->find(ProductWish::fromModel([], [])),
            $asksBack, $picked->isNotEmpty() => $found,
            default => array_filter($found, fn (FoundProduct $product): bool => $product->matched),
        };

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
            Log::notice('ProductAgent::checked replaced a text of the model.', ['agent' => 'products', 'faults' => $check->faults($text)]);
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
