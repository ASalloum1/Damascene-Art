<?php

namespace App\Services\assistant;

use App\Services\search\SearchText;

/**
 * Whether a model's words can stand before a customer (#199). A price that is one digit wrong looks as true as the
 * right one, so words go too soon rather than too late: the cards carry the names and the prices from the database.
 */
final readonly class AnswerCheck
{
    /**
     * A web address, with or without its beginning, or an email. The model knows none of the store's: it writes
     * {email}, and the window puts the store's line there.
     */
    public const ADDRESS = '~(?:https?://|www\.)[^\s<>()\[\]]+|[\w.+\-]+@[\w\-]+(?:\.[\w\-]+)+|\b(?:[a-z0-9\-]+\.)+[a-z]{2,}\b~iu';

    /** Two sentences without a space between them: "3 days.You can". */
    private const NO_ADDRESS = '/^[a-z]+\.[A-Z][a-z]*$/';

    /** Nine digits or more, however they are parted. */
    private const PHONE = '~\d(?:[ .()/\-]{0,2}\d){8,}~u';

    /** Spelled numbers up to this one are ordinary words: «واحدة من أجمل», "one of the two". */
    private const ORDINARY = 10;

    // The words below are folded (SearchText::fold): without «ال», and with ه for ة and ي for ى.

    /** At the beginning of an answer these agree with the customer. */
    private const YES = '/^(?:نعم|اجل|صحيح|بالفعل|فعلا|تماما|بالضبط|اكيد|طبعا|yes|right|correct|exactly|indeed|true)$/u';

    /** What only the store's policies can promise: the product agent never read them. «وردة» and «نرد» are patterns. */
    private const PROMISE = '/^(?:[وف]?[بل]?(?:توصيل.*|شحن.*|مجان.*|ضمان.*|مضمون.*|كفال.*|مكفول.*|ارجاع.*|استرجاع.*|استرداد.*|استبدال.*)'
        .'|[وف]?س?[نيت](?:وصل.*|شحن.*|ضمن.*|كفل.*|رجع.*|سترج.*|سترد.*|ستبدل.*|رد(?:ه|ها))|[وف]?س?[يت]صل(?:ك|كم)?|رد(?:ه|ها)'
        .'|deliver.*|ship|ships|shipped|shipping|arriv.*|free|guarantee.*|warrant.*|refund.*|return.*|exchang.*|replac.*|money)$/u';

    /** What a product costs. «ميزانيتك» is the customer's own number. */
    private const COST = '/^[وبف]?(?:سعر.*|اسعار.*|ثمن.*|تكلف.*|كلفت.*|يكلف.*|pric.*|costs?)$/u';

    /** Only the prices say what is cheap, and the code reads them. */
    private const CHEAP = '/^[وبفل]?(?:ارخص.*|رخيص.*|اغلي|cheap.*|dearest|expensive|affordable)$/u';

    private const RANK = '/^[وب]?(?:اقل.*|ادني|اعلي|اخفض|منخفض.*|low|lower|lowest|high|higher|highest|least)$/u';

    private const BUDGET = '/^[وبفل]?(?:ميزاني.*|budget.*)$/u';

    private const INSIDE = '/^[وب]?(?:ضمن|حدود|within|under)$/u';

    private const ABOVE = '/^(?:اعلي|فوق|اكثر|[يت]تجاوز.*|[يت]زيد.*|above|over|beyond|exceed.*|higher|more)$/u';

    private const DISCOUNT = '/^[وبفل]?(?:تخفيض.*|مخفض.*|خصم.*|خصومات|تنزيل.*|حسم.*|discount.*|sales?|reduced|reduction)$/u';

    /** Beside a number these tell how many there are. «هدية تبقى ذكرى» does not. */
    private const LEFT = '/^[وف]?(?:[يت]?بق[يت].*|باقي.*|متبقي.*|مخزون.*|remain.*|left|stock)$/u';

    private const LAST_ONE = '/\b(?:اخر|last|final) (?:قطع|منتج|حب|واحد|one|piece)/u';

    private const AVAILABLE = '/^(?:متوفر.*|متاح.*|موجود.*|[يت]توفر|available|stock)$/u';

    private const NOT = '/^و?(?:غير|ليس.*|لم|لا|not|isnt|longer)$/u';

    private const SHELL = '/^[وبفل]{0,2}(?:صدف.*|اصداف.*|shells?|pearl|nacre)$/u';

    private const NATURAL = '/^[وبفل]{0,2}(?:طبيعي.*|حقيقي.*|اصلي.*|natural.*|real|genuine.*|authentic.*)$/u';

    private const ARTIFICIAL = '/^[وبفل]{0,2}(?:صناعي.*|اصطناعي.*|مقلد.*|تقليد|بلاستيك.*|artificial.*|synthetic.*|imitation|fake|plastic)$/u';

    /** «طبيعي وليس صناعياً»: it names both kinds and still means one. */
    private const NOT_ARTIFICIAL = '/\b[وف]?(?:غير|ليس\p{L}*|لا|بلا|بدون|not|never|no|isn) (?:(?:باي|اي|any|an?|t) )?(?:صدف\p{L}* )?(?:صناعي|اصطناعي|مقلد|تقليد|بلاستيك|artificial|synthetic|imitation|fake|plastic)/u';

    private const STILL = '/^(?:زال.*|[يت]زال)$/u';

    /**
     * @param  list<string>  $said  the customer's own words
     * @param  list<float>  $prices  what the shop asks: of the products shown, or in the store's texts
     * @param  list<float>  $numbers  in the texts of the products shown, and how many they are
     * @param  list<list<string>>  $names  the words of each name that may stand in quotation marks
     * @param  string|null  $site  the host that a link in an ordinary answer may lead to
     */
    private function __construct(
        private bool $aboutProducts,
        private array $said,
        private array $prices,
        private array $numbers = [],
        private array $names = [],
        private bool $discounts = true,
        private bool $soldOut = false,
        private bool $withinBudget = false,
        private ?string $site = null,
    ) {}

    /**
     * Beside cards, any number at all has to come from the shop. A name in quotation marks is the name of a product
     * that the search found, or words of the customer. One wrong sentence takes the whole text with it, because what
     * is left could speak of what is gone.
     *
     * @param  list<FoundProduct>  $shown
     * @param  list<string>  $customerWords
     * @param  list<FoundProduct>  $found
     * @param  bool  $withinBudget  the customer named the most they would pay, and every product shown costs no more
     */
    public static function aboutProducts(array $shown, array $customerWords, array $found = [], bool $withinBudget = false): self
    {
        $texts = array_map(fn (FoundProduct $product): string => implode("\n", [
            $product->name, $product->englishName, $product->details, $product->detailsEn,
        ]), $shown);

        return new self(
            true,
            $customerWords,
            self::prices($shown),
            [...self::numbers($texts), (float) count($shown)],
            array_map(fn (?string $name): array => SearchText::fold((string) $name), [...$customerWords, ...array_column([...$shown, ...$found], 'name'), ...array_column([...$shown, ...$found], 'englishName')]),
            discounts: array_filter(array_column($shown, 'was')) !== [],
            soldOut: in_array(false, array_column($shown, 'available'), true),
            withinBudget: $withinBudget,
        );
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
        return new self(false, $customerWords, [...self::prices($shownBefore), ...$storeAmounts], site: $site);
    }

    public function keep(string $text): string
    {
        $sentences = self::sentences($text);
        $kept = array_filter($sentences, fn (string $sentence): bool => $this->fault($sentence) === null);

        return match (true) {
            count($kept) === count($sentences) => $text,
            $this->aboutProducts => '',
            default => trim(implode('', $kept)),
        };
    }

    /** @return list<string> what kind of thing was wrong, for the log: the text itself does not belong there */
    public function faults(string $text): array
    {
        return array_values(array_unique(array_filter(array_map($this->fault(...), self::sentences($text)))));
    }

    private function fault(string $sentence): ?string
    {
        $words = SearchText::fold($sentence);

        return match (true) {
            $this->namesAnUnknownAmount($sentence, $words) => 'amount',
            $this->givesAnAddress($sentence) => 'address',
            $this->saysWhichShell($words) => 'shell',
            ! $this->aboutProducts => null,
            $this->agreesWithAPrice($words) => 'yes',
            self::has(self::PROMISE, $words) => 'promise',
            ! $this->discounts && self::has(self::DISCOUNT, $words) => 'discount',
            self::has(self::CHEAP, $words), self::has(self::COST, $words) && self::has(self::RANK, $words) => 'rank',
            self::speaksOfBudget($words) && (! $this->withinBudget || self::has(self::ABOVE, $words)) => 'budget',
            $this->tellsTheStock($sentence, $words) => 'stock',
            ! $this->quotesOnlyNames($sentence) => 'name',
            default => null,
        };
    }

    /** @param  list<string>  $words */
    private function namesAnUnknownAmount(string $sentence, array $words): bool
    {
        $amounts = Amounts::in((string) preg_replace('/^\s*\d+[.)]\s/u', '', $sentence));
        // «نعم، سعره 40 دولاراً» repeats what the customer believes, not what the shop asks.
        $theirs = self::has(self::COST, $words) || self::saysYes($words) || ($this->aboutProducts && ! self::speaksOfBudget($words)) ? [] : self::numbers($this->said);
        foreach ($amounts as $amount) {
            $isMoney = $amount['money'] !== null || ($amount['price'] && ! $amount['counted']);
            $matters = $isMoney || ($this->aboutProducts && ! ($amount['spelled'] && $amount['value'] <= self::ORDINARY));
            $allowed = [...$this->prices, ...$theirs, ...($isMoney ? [] : $this->numbers)];
            if ($amount['money'] === 'other' || ($matters && ! in_array($amount['value'], $allowed, true))) {
                return true;
            }
        }

        // «ببضعة دولارات»: money, and no number that could be compared.
        return $this->aboutProducts && Amounts::namesMoney($sentence) && array_filter(array_column($amounts, 'money')) === [];
    }

    /**
     * «نعم، هذا صحيح» to a price: whether it is right is for the shop to say. To a budget that everything shown keeps, yes is true.
     *
     * @param  list<string>  $words
     */
    private function agreesWithAPrice(array $words): bool
    {
        return self::saysYes($words) && ! $this->withinBudget && Amounts::namesMoney((string) array_last($this->said));
    }

    /** @param  list<string>  $words */
    private static function saysYes(array $words): bool
    {
        return preg_match(self::YES, $words[0] ?? '') === 1;
    }

    /**
     * Some products have natural shell and some artificial, and the shop's data does not say which (the owner, 2026-12-28).
     * The store's own texts call it natural in many places, so a model that repeats them is stopped here. To a customer
     * who asks about it, «نعم» and "all our materials are natural" say it too.
     *
     * @param  list<string>  $words
     */
    private function saysWhichShell(array $words): bool
    {
        $isAsked = self::asksWhichShell((string) array_last($this->said));
        if ((! $isAsked && ! self::has(self::SHELL, $words)) || self::namesBoth($words)) {
            return false;
        }

        return self::has(self::NATURAL, $words) || self::has(self::ARTIFICIAL, $words) || ($isAsked && self::saysYes($words));
    }

    /** @param  list<string>  $words */
    private static function namesBoth(array $words): bool
    {
        return self::has(self::NATURAL, $words) && self::has(self::ARTIFICIAL, $words) && preg_match(self::NOT_ARTIFICIAL, implode(' ', $words)) === 0;
    }

    /** Whether the customer wants to know, or asks for, natural or artificial shell. */
    public static function asksWhichShell(string $message): bool
    {
        $words = SearchText::fold($message);

        return self::has(self::SHELL, $words) && (self::has(self::NATURAL, $words) || self::has(self::ARTIFICIAL, $words));
    }

    /** That there are both kinds, in the model's own words. */
    public static function tellsOfBothShells(string $text): bool
    {
        return array_any(self::sentences($text), fn (string $sentence): bool => self::namesBoth(SearchText::fold($sentence)));
    }

    /** One that the customer wrote may be repeated to them, and an ordinary answer may link to our own site. */
    private function givesAnAddress(string $sentence): bool
    {
        $digits = fn (string $text): string => (string) preg_replace('/\D+/', '', implode('', SearchText::fold($text)));
        preg_match_all(self::PHONE, $sentence, $phones);
        preg_match_all(self::ADDRESS, $sentence, $addresses);

        return array_any($phones[0], fn (string $phone): bool => array_all($this->said, fn (string $words): bool => ! str_contains($digits($words), $digits($phone))))
            || array_any($addresses[0], fn (string $address): bool => $this->aboutProducts || (! $this->isOurs($address) && preg_match(self::NO_ADDRESS, $address) === 0
                && array_all($this->said, fn (string $words): bool => str_contains($address, '/') || mb_stripos($words, $address) === false)));
    }

    private function isOurs(string $address): bool
    {
        return $this->site !== null && $this->site === (parse_url($address, PHP_URL_HOST) ?? $address);
    }

    /** @param  list<string>  $words */
    private function tellsTheStock(string $sentence, array $words): bool
    {
        if (preg_match(self::LAST_ONE, implode(' ', $words)) === 1 || (self::has(self::LEFT, $words) && Amounts::in($sentence) !== [])) {
            return true;
        }

        return $this->soldOut && self::has(self::AVAILABLE, $words) && (! self::has(self::NOT, $words) || self::has(self::STILL, $words));
    }

    private function quotesOnlyNames(string $sentence): bool
    {
        preg_match_all('/[«“"]([^«»“”"]+)[»”"]/u', $sentence, $quoted);

        // Part of a name is enough: «الصندوق المثمّن» for «صندوق موزاييك مثمّن».
        return array_all($quoted[1], fn (string $name): bool => array_any($this->names, fn (array $known): bool => array_diff(SearchText::fold($name), $known) === []));
    }

    /** @param  list<string>  $words */
    private static function speaksOfBudget(array $words): bool
    {
        return self::has(self::BUDGET, $words) || (self::has(self::COST, $words) && self::has(self::INSIDE, $words));
    }

    /** @param  list<string>  $words */
    private static function has(string $pattern, array $words): bool
    {
        return preg_grep($pattern, $words) !== [];
    }

    /** @return list<string> each with the space before it, so that they can be put together again */
    private static function sentences(string $text): array
    {
        // After «1.» a step goes on, and so does the 5 of «$95.50».
        return preg_split('/(?<=[.!?؟؛])(?<!^\d\.)(?<!\n\d\.)(?=\s)|(?<=\n)/u', $text) ?: [];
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
