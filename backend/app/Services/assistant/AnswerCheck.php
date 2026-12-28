<?php

namespace App\Services\assistant;

/**
 * Takes a sentence out of a model's answer when it holds an amount that neither the shop nor the customer
 * named (#199). A price that is one digit wrong looks as true as the right one, so a sentence goes too
 * soon rather than too late: the cards under it carry the names and the prices from the database.
 */
final readonly class AnswerCheck
{
    /** Spelled numbers up to this one are ordinary words: «واحدة من أجمل», "one of the two". */
    private const ORDINARY = 10;

    /** @param  list<float>  $allowed */
    private function __construct(
        private array $allowed,
        private bool $everyNumber,
    ) {}

    /**
     * Under cards, any number at all has to come from somewhere: a price, a size, a discount.
     *
     * @param  list<FoundProduct>  $shown
     * @param  list<string>  $customerWords
     */
    public static function aboutProducts(array $shown, array $customerWords): self
    {
        $texts = array_map(fn (FoundProduct $product): string => implode("\n", [
            $product->name, $product->englishName, $product->details, $product->detailsEn,
        ]), $shown);

        return new self([...self::prices($shown), ...self::numbers([...$customerWords, ...$texts]), (float) count($shown)], true);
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

        return true;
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
