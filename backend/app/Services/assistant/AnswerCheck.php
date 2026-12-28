<?php

namespace App\Services\assistant;

use App\Services\search\SearchText;

/**
 * Whether a model's words can stand before a customer (#199). An amount that neither the shop nor the customer
 * named, or an address that is not ours, cannot. A price that is one digit wrong looks as true as the right one,
 * so words go too soon rather than too late: the cards carry the names and the prices from the database.
 */
final readonly class AnswerCheck
{
    /** Spelled numbers up to this one are ordinary words: «واحدة من أجمل», "one of the two". */
    private const ORDINARY = 10;

    /** The model knows neither for the store: it writes {phone}, and the window puts the store's line there. */
    private const PHONE = '/\d(?:[ .\-]?\d){8,}/u';

    private const EMAIL = '/[\w.+\-]+@[\w\-]+(?:\.[\w\-]+)+/u';

    /** What only the store's policies can promise, in folded words: the product agent never read them. */
    private const PROMISE = '/^[وبفل]?(?:توصيل.*|[نيت]وصل.*|شحن.*|[نيت]شحن.*|مجان.*|ضمان.*|[نيت]ضمن.*|مضمون.*|كفال.*|مكفول.*|ارجاع.*|[نيت]رجع.*|استرجاع.*|استرداد.*|استبدال.*|deliver.*|ship|ships|shipped|shipping|free|guarantee.*|warrant.*|refund.*|return.*|exchang.*)$/u';

    /** What a product costs. «ميزانيتك» is the customer's own number. */
    private const COST = '/^[وبف]?(?:سعر.*|اسعار.*|ثمن.*|تكلف.*|كلفت.*|يكلف.*|pric.*|costs?)$/u';

    private const DISCOUNT = '/^[وبفل]?(?:تخفيض.*|مخفض.*|خصم.*|خصومات|تنزيل.*|حسم.*|discount.*|sales?|reduced|reduction)$/u';

    /**
     * @param  list<float>  $allowed
     * @param  list<float>  $prices  of the products shown
     * @param  list<list<string>>|null  $names  the words of each name that may stand in quotation marks; null: anything
     * @param  string|null  $site  the host that a link in an ordinary answer may lead to
     * @param  list<string>  $said  the customer's own words
     */
    private function __construct(
        private array $allowed,
        private bool $aboutProducts,
        private array $prices = [],
        private bool $discounts = true,
        private ?array $names = null,
        private ?string $site = null,
        private array $said = [],
    ) {}

    /**
     * Beside cards, any number at all has to come from somewhere: a price, a size, a discount. A name in quotation
     * marks is the name of a product that the search found, or words of the customer. One wrong sentence takes the
     * whole text with it, because what is left could speak of what is gone.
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

        return new self([...self::prices($shown), ...self::numbers([...$customerWords, ...$texts]), (float) count($shown)], true, self::prices($shown), array_filter(array_column($shown, 'was')) !== [], $names);
    }

    /**
     * In an ordinary answer, days, hours and steps are fine; an amount of money is not, unless it is known.
     *
     * @param  list<string>  $customerWords
     * @param  list<FoundProduct>  $shownBefore
     * @param  list<float>  $storeAmounts  the amounts in the store's own texts that the model was given
     * @param  string|null  $site  the host of the customer site
     */
    public static function aboutTheStore(array $customerWords, array $shownBefore, array $storeAmounts = [], ?string $site = null): self
    {
        return new self([...self::prices($shownBefore), ...self::numbers($customerWords), ...$storeAmounts], false, site: $site, said: $customerWords);
    }

    public function keep(string $text): string
    {
        // After «1.» a step goes on, and so does the 5 of «$95.50».
        $sentences = preg_split('/(?<=[.!?؟؛])(?<!^\d\.)(?<!\n\d\.)(?=\s)|(?<=\n)/u', $text) ?: [];
        $kept = array_filter($sentences, $this->isHonest(...));

        return match (true) {
            count($kept) === count($sentences) => $text,
            $this->aboutProducts => '',
            default => trim(implode('', $kept)),
        };
    }

    private function isHonest(string $sentence): bool
    {
        $words = SearchText::fold($sentence);
        $costs = preg_grep(self::COST, $words) !== [];
        foreach (Amounts::in((string) preg_replace('/^\s*\d+[.)]\s/u', '', $sentence)) as $amount) {
            if ($amount['money'] === 'other') {
                return false;
            }
            $ordinary = $amount['spelled'] && $amount['value'] <= self::ORDINARY;
            $matters = $amount['money'] !== null || ($this->aboutProducts ? ! $ordinary : $amount['price'] && ! $amount['counted']);
            // «نعم، سعره 40 دولاراً» repeats what the customer believes, not what the shop asks.
            $allowed = $this->aboutProducts && $amount['money'] !== null && $costs ? $this->prices : $this->allowed;
            if ($matters && ! in_array($amount['value'], $allowed, true)) {
                return false;
            }
        }

        if (! $this->aboutProducts) {
            return $this->linksOnlyToUs($sentence) && $this->givesNoNumberOrEmail($sentence);
        }

        return preg_match('~https?://|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b~iu', $sentence) === 0
            && preg_grep(self::PROMISE, $words) === []
            && ($this->discounts || preg_grep(self::DISCOUNT, $words) === [])
            && $this->quotesOnlyNames($sentence);
    }

    private function linksOnlyToUs(string $sentence): bool
    {
        preg_match_all('~https?://[^\s<>()\[\]]+~iu', $sentence, $links);

        return array_all($links[0], fn (string $link): bool => $this->site !== null && parse_url($link, PHP_URL_HOST) === $this->site);
    }

    /** One that the customer wrote may be repeated to them. */
    private function givesNoNumberOrEmail(string $sentence): bool
    {
        $digits = fn (string $text): string => (string) preg_replace('/\D+/', '', implode('', SearchText::fold($text)));
        preg_match_all(self::PHONE, $sentence, $phones);
        preg_match_all(self::EMAIL, $sentence, $emails);

        return array_all($phones[0], fn (string $phone): bool => array_any($this->said, fn (string $words): bool => str_contains($digits($words), $digits($phone))))
            && array_all($emails[0], fn (string $email): bool => array_any($this->said, fn (string $words): bool => mb_stripos($words, $email) !== false));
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
