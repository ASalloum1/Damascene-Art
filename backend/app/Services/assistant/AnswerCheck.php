<?php

namespace App\Services\assistant;

use App\Services\search\SearchText;

/**
 * Takes a sentence out of a model's answer when it holds an amount that neither the shop nor the customer
 * named (#199). A price that is one digit wrong looks as true as the right one, so a sentence goes too
 * soon rather than too late: the cards under it carry the names and the prices from the database.
 */
final readonly class AnswerCheck
{
    /** Spelled numbers up to this one are ordinary words: «واحدة من أجمل», "one of the two". */
    private const ORDINARY = 10;

    /**
     * @param  list<float>  $allowed
     * @param  list<list<string>>|null  $names  the words of each name that may stand in quotation marks; null: anything
     */
    private function __construct(
        private array $allowed,
        private bool $everyNumber,
        private ?array $names = null,
    ) {}

    /**
     * Under cards, any number at all has to come from somewhere: a price, a size, a discount. And a name in
     * quotation marks is the name of a product that the search found, or words of the customer.
     *
     * @param  list<FoundProduct>  $shown
     * @param  list<string>  $customerWords
     * @param  list<FoundProduct>  $found
     */
    public static function aboutProducts(array $shown, array $customerWords, array $found = []): self
    {
        $names = array_map(fn (?string $name): array => SearchText::fold((string) $name), [...$customerWords, ...array_column([...$shown, ...$found], 'name'), ...array_column([...$shown, ...$found], 'englishName')]);
        $texts = array_map(fn (FoundProduct $product): string => implode("\n", [
            $product->name, $product->englishName, $product->details, $product->detailsEn,
        ]), $shown);

        return new self([...self::prices($shown), ...self::numbers([...$customerWords, ...$texts]), (float) count($shown)], true, $names);
    }

    /**
     * In an ordinary answer, days, hours and steps are fine; an amount of money is not, unless it is known.
     *
     * @param  list<string>  $customerWords
     * @param  list<FoundProduct>  $shownBefore
     * @param  list<float>  $storeAmounts  the amounts in the store's own texts that the model was given
     */
    public static function aboutTheStore(array $customerWords, array $shownBefore, array $storeAmounts = []): self
    {
        return new self([...self::prices($shownBefore), ...self::numbers($customerWords), ...$storeAmounts], false);
    }

    public function keep(string $text): string
    {
        // After «1.» a step goes on, and so does the 5 of «$95.50».
        $sentences = preg_split('/(?<=[.!?؟؛])(?<!^\d\.)(?<!\n\d\.)(?=\s)|(?<=\n)/u', $text) ?: [];
        $kept = array_filter($sentences, $this->isHonest(...));

        return count($kept) === count($sentences) ? $text : trim(implode('', $kept));
    }

    private function isHonest(string $sentence): bool
    {
        foreach (Amounts::in((string) preg_replace('/^\s*\d+[.)]\s/u', '', $sentence)) as $amount) {
            if ($amount['money'] === 'other') {
                return false;
            }
            $ordinary = $amount['spelled'] && $amount['value'] <= self::ORDINARY;
            $matters = $amount['money'] !== null || ($this->everyNumber ? ! $ordinary : $amount['price'] && ! $amount['counted']);
            if ($matters && ! in_array($amount['value'], $this->allowed, true)) {
                return false;
            }
        }

        return $this->names === null || $this->quotesOnlyNames($sentence);
    }

    private function quotesOnlyNames(string $sentence): bool
    {
        preg_match_all('/[«“"]([^«»“”"]+)[»”"]/u', $sentence, $quoted);

        // Part of a name is enough: «الصندوق المثمّن» for «صندوق موزاييك مثمّن».
        return array_all($quoted[1], fn (string $name): bool => array_any($this->names ?? [], fn (array $known): bool => array_diff(SearchText::fold($name), $known) === []));
    }

    /**
     * @param  list<FoundProduct>  $products
     * @return list<float>
     */
    private static function prices(array $products): array
    {
        return array_values(array_filter([...array_column($products, 'price'), ...array_column($products, 'was')], fn (?float $price): bool => $price !== null));
    }

    /**
     * @param  list<string>  $texts
     * @return list<float>
     */
    private static function numbers(array $texts): array
    {
        return array_merge(...array_map(fn (string $text): array => array_column(Amounts::in($text), 'value'), $texts), ...[[]]);
    }
}
