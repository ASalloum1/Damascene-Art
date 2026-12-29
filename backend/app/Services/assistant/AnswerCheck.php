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

    /** A local number needs a contact word beside it. Dates and order numbers can have as many digits. */
    private const CONTACT = '\b(?:call|phone|dial|tel|whatsapp|contact|اتصل\p{L}*|تواصل\p{L}*|واتساب|هاتف\p{L}*|جوال\p{L}*|رقمنا)\b';

    /** Spelled numbers up to this one are ordinary words: «واحدة من أجمل», "one of the two". */
    private const ORDINARY = 10;

    // The words below are folded (SearchText::fold): without «ال», and with ه for ة and ي for ى.

    /** These agree with the customer. «بالضبط» and «بالفعل» lose their beginning in the folding. */
    private const YES = '/\b(?:نعم|اجل|ايوا|ايوه|اي نعم|صحيح|فعلا?|تماما|ضبط|اكيد|تاكيد|طبعا|معك حق|حق معك|(?:كما|متل ما|مثل ما) (?:قلت|ذكرت|تفضلت|حكيت)|كلامك'
        .'|yes|yep|yeah|yup|right|correct|exactly|precisely|indeed|true|sure|certainly|absolutely|definitely|of course|as you (?:said|say|mentioned))\b/u';

    /** At the beginning of a sentence. «لا توجد» and «لا يحب» count here too. */
    private const NO = '/^(?:و?لا|كلا|ابدا|no|nope|never|not)\b/u';

    /** An answer with a no: «لا، هو أصغر». */
    private const ANSWERS_NO = '/^\s*(?:لا|كلا|no|nope)\s*(?:[،,.!؛;:]|$)/iu';

    /** What this costs is no price of a product. */
    private const DELIVERY = '/^[وفبل]{0,2}(?:توصيل.*|شحن.*|deliver.*|ship|shipping|shipped)$/u';

    /** Delivery policy can be explained, but the shop sets no day of arrival. */
    private const ARRIVAL = '\b(?:deliver\w*|arriv\w*|[وف]?(?:توصيل\p{L}*|تسليم\p{L}*|وصول\p{L}*|س?[يت]صل\p{L}*|س?نوصل\p{L}*))\b';

    private const COMMITMENT = '\b(?:guarantee\w*|promise\w*|[وس]?نضمن\p{L}*|ضمان|مضمون\p{L}*|نعدكم)\b';

    private const DAY = '\b(?:today|tomorrow|(?:on|by) [a-z]+day|غدا?|بكر[اه]|يوم (?:احد|اثنين|ثلاثا|اربعا|خميس|جمعه|سبت))\b';

    /** A question for a cost: a bare number that answers it is money. «مرحبا بكم» asks for none. */
    private const ASKS_THE_COST = '/^و?بكم\b|\b(?:قديش|اديش|بقديش|كم \p{L}{0,2}(?:توصيل|شحن|كلف|تكلف|اجر|سعر|ثمن|رسوم)\p{L}*|[وبفل]?(?:سعر|اسعار|ثمن|اجره|اجور|رسوم)\p{L}*|\p{L}{0,2}كلف\p{L}*|how much|prices?|costs?|fees?|charges?)\b/u';

    /** The customer's own money: «لديك 120 دولاراً». */
    private const THEIRS = '/^[وف]?(?:لديك|معك|عندك|ميزاني.*|budget.*|have)$/u';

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

    private const FITS = '/^(?:[تين]?ناسب.*|مناسب.*|[تي]لا[ئي]م.*|fits?|suits?|matches)$/u';

    /** How a customer names the most that they would pay: a yes to that is no yes to a price. */
    private const UP_TO = '/^[وب]?(?:ميزاني.*|ضمن|حدود|تحت|لحد|لغايه|اقصي|اكثر|[يت]تجاوز.*|budget.*|within|under|below|up|most|max.*)$/u';

    private const ABOVE = '/^(?:اعلي|فوق|اكثر|[يت]تجاوز.*|[يت]زيد.*|above|over|beyond|exceed.*|higher|more)$/u';

    private const DISCOUNT = '/^[وبفل]?(?:تخفيض.*|مخفض.*|خصم.*|خصومات|تنزيل.*|حسم.*|discount.*|sales?|reduced|reduction)$/u';

    /** Beside a number these tell how many there are. «هدية تبقى ذكرى» does not. */
    private const LEFT = '/^[وف]?(?:[يت]?بق[يت].*|باقي.*|متبقي.*|مخزون.*|remain.*|left|stock)$/u';

    private const LAST_ONE = '/\b(?:اخر|last|final) (?:قطع|منتج|حب|واحد|one|piece)/u';

    private const AVAILABLE = '/^(?:[وف]?(?:متوفر.*|متاح.*|موجود.*|[يت]توفر)|available|stock)$/u';

    private const NOT = '/^و?(?:غير|ليس.*|لم|لا|not|isnt|longer)$/u';

    private const STILL = '/^(?:زال.*|[يت]زال)$/u';

    /**
     * @param  list<string>  $said  the customer's own words
     * @param  list<float>  $prices  of the products shown
     * @param  list<float>  $storeAmounts  the amounts in the store's texts
     * @param  list<float>  $numbers  in the texts of the products shown, and how many they are
     * @param  list<list<string>>  $names  the words of each name that may stand in quotation marks
     * @param  string|null  $site  the host that a link in an ordinary answer may lead to
     * @param  list<string>  $asked  the facts of the owner that the customer asks about (OwnerFacts)
     * @param  list<string>|null  $woods  what the texts of the products shown name
     */
    private function __construct(
        private bool $aboutProducts,
        private array $said,
        private array $prices,
        private array $storeAmounts = [],
        private array $numbers = [],
        private array $names = [],
        private bool $discounts = true,
        private bool $soldOut = false,
        private bool $withinBudget = false,
        private ?string $site = null,
        private array $asked = [],
        private ?array $woods = null,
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
     * @param  list<string>  $asked  the facts of the owner that the customer asks about (OwnerFacts)
     */
    public static function aboutProducts(array $shown, array $customerWords, array $found = [], bool $withinBudget = false, array $asked = []): self
    {
        $texts = array_map(fn (FoundProduct $product): string => implode("\n", [
            $product->name, $product->englishName, $product->details, $product->detailsEn,
        ]), $shown);

        return new self(
            true,
            $customerWords,
            self::prices($shown),
            numbers: [...self::numbers($texts), (float) count($shown)],
            names: array_map(fn (?string $name): array => SearchText::fold((string) $name), [...$customerWords, ...array_column([...$shown, ...$found], 'name'), ...array_column([...$shown, ...$found], 'englishName')]),
            discounts: array_filter(array_column($shown, 'was')) !== [],
            soldOut: in_array(false, array_column($shown, 'available'), true),
            withinBudget: $withinBudget,
            asked: $asked,
            woods: OwnerFacts::woodsIn(implode("\n", $texts)),
        );
    }

    /**
     * In an ordinary answer, days, hours and steps are fine; an amount of money is not, unless it is known.
     *
     * @param  list<string>  $customerWords
     * @param  list<FoundProduct>  $shownBefore
     * @param  list<float>  $storeAmounts  the amounts in the store's own texts that the model was given
     * @param  string|null  $site  the host of the customer site
     * @param  list<string>  $asked  the facts of the owner that the customer asks about (OwnerFacts)
     */
    public static function aboutTheStore(array $customerWords, array $shownBefore, array $storeAmounts = [], ?string $site = null, array $asked = []): self
    {
        return new self(false, $customerWords, self::prices($shownBefore), $storeAmounts, site: $site, asked: $asked);
    }

    public function keep(string $text): string
    {
        $sentences = array_map(OwnerFacts::withoutKindOfShell(...), self::sentences($text));
        $kept = array_filter($sentences, fn (string $sentence): bool => $this->fault($sentence) === null);

        return match (true) {
            count($kept) === count($sentences) => implode('', $sentences),
            $this->aboutProducts => '',
            default => trim(implode('', $kept)),
        };
    }

    /** @return list<string> what kind of thing was wrong, for the log: the text itself does not belong there */
    public function faults(string $text): array
    {
        $sentences = self::sentences($text);
        $plain = array_map(OwnerFacts::withoutKindOfShell(...), $sentences);

        return array_values(array_unique(array_filter([$plain === $sentences ? null : 'shell', ...array_map($this->fault(...), $plain)])));
    }

    private function fault(string $sentence): ?string
    {
        $words = SearchText::fold($sentence);
        $fact = OwnerFacts::spokenOf($words, $this->asked, $this->woods);

        return match (true) {
            $this->namesAnUnknownAmount($sentence, $words) => 'amount',
            $this->givesAnAddress($sentence, $words) => 'address',
            $fact !== null => $fact,
            $this->asked !== [] && preg_match(self::NO, implode(' ', $words)) === 1 => 'no',
            preg_match(self::ANSWERS_NO, $sentence) === 1 && $this->isAskedAboutASize() => 'no',
            self::saysYes($words) && ($this->asked !== [] || $this->isAskedAboutASize() || $this->isAskedAboutANumber()) => 'yes',
            $this->tellsTheStock($sentence, $words) => 'stock',
            ! $this->aboutProducts && self::promisesDelivery($words) => 'promise',
            ! $this->aboutProducts => null,
            self::has(self::PROMISE, $words) => 'promise',
            ! $this->discounts && self::has(self::DISCOUNT, $words) => 'discount',
            self::has(self::CHEAP, $words), self::has(self::COST, $words) && self::has(self::RANK, $words) => 'rank',
            self::speaksOfBudget($words) && ! self::asksForTheBudget($sentence, $words) && (! $this->withinBudget || self::has(self::ABOVE, $words)) => 'budget',
            ! $this->quotesOnlyNames($sentence) => 'name',
            default => null,
        };
    }

    /** @param  list<string>  $words */
    private function namesAnUnknownAmount(string $sentence, array $words): bool
    {
        $amounts = Amounts::in((string) preg_replace('/^\s*\d+[.)]\s/u', '', $sentence));
        // «نعم، سعره 40 دولاراً» repeats what the customer believes, not what the shop asks.
        $isTheirs = $this->aboutProducts ? self::speaksOfBudget($words) : self::has(self::THEIRS, $words);
        $theirs = ! $isTheirs || self::has(self::COST, $words) || self::saysYes($words) ? [] : self::numbers($this->said);
        $question = $this->aboutProducts ? [] : SearchText::fold((string) array_last($this->said));
        $asksTheCost = preg_match(self::ASKS_THE_COST, implode(' ', $question)) === 1;
        $known = ! $this->aboutProducts && self::has(self::DELIVERY, [...$words, ...$question]) ? $this->storeAmounts : [...$this->prices, ...$this->storeAmounts];
        foreach ($amounts as $amount) {
            $isOrdinary = $amount['spelled'] && $amount['value'] <= self::ORDINARY;
            // «التوصيل بـ 40», and «بخمسة» to somebody who asks what it costs. «طريقة شحن واحدة» is no price.
            $isBare = ! $this->aboutProducts && ($isOrdinary ? $asksTheCost && $amount['for'] : $asksTheCost || $amount['for']);
            $isMoney = $amount['money'] !== null || (! $amount['counted'] && ($amount['price'] || $isBare));
            $matters = $isMoney || ($this->aboutProducts && ! $isOrdinary);
            $allowed = [...$known, ...$theirs, ...($isMoney ? [] : $this->numbers)];
            if ($amount['money'] === 'other' || ($matters && ! in_array($amount['value'], $allowed, true))) {
                return true;
            }
        }

        // «ببضعة دولارات»: money, and no number that could be compared.
        return $this->aboutProducts && Amounts::namesMoney($sentence) && array_filter(array_column($amounts, 'money')) === [];
    }

    /**
     * To «الصندوق بـ 40، مو؟» a model could say «نعم، هذا صحيح»: whether a number is right is for the shop to say. To a
     * budget that everything shown keeps, and to an amount in the store's texts that is no product's price, yes is true.
     * The budget excuses only the part of the question that names it.
     */
    private function isAskedAboutANumber(): bool
    {
        $asked = (string) array_last($this->said);
        $isPrice = fn (array $amount): bool => $amount['money'] !== null
            || (! $amount['counted'] && ($amount['price'] || $amount['for'] || ($this->aboutProducts && $amount['value'] > self::ORDINARY)));
        if ($this->aboutProducts) {
            $parts = preg_split('/[،؛;!?؟\n]|[,.](?!\d)/u', $asked) ?: [];

            return array_any($parts, fn (string $part): bool => (array_any(Amounts::in($part), $isPrice) || Amounts::namesMoney($part))
                && ! ($this->withinBudget && self::has(self::UP_TO, SearchText::fold($part))));
        }
        $named = array_filter(Amounts::in($asked), $isPrice);

        return $named !== [] && (self::has(self::COST, SearchText::fold($asked)) || array_diff(array_column($named, 'value'), $this->storeAmounts) !== []);
    }

    /** «طوله 40 سم، مو؟»: the 40 in the text can be the height, so neither a yes nor a no of a model is known to be right. */
    private function isAskedAboutASize(): bool
    {
        return in_array(true, array_column(Amounts::in((string) array_last($this->said)), 'measured'), true);
    }

    /** @param  list<string>  $words */
    private static function saysYes(array $words): bool
    {
        return preg_match(self::YES, implode(' ', $words)) === 1;
    }

    /**
     * One that the customer wrote may be repeated to them, and an ordinary answer may link to our own site.
     *
     * @param  list<string>  $words
     */
    private function givesAnAddress(string $sentence, array $words): bool
    {
        preg_match_all(self::PHONE, $sentence, $phones);
        if (preg_match('/'.self::CONTACT.'/u', implode(' ', $words))) {
            $numbers = Amounts::withDigits($words);
            preg_match_all('/'.self::CONTACT.'(?:(?: \p{L}+){0,3} (?:at|on|علي))?(?: (?:us|number|is|بنا|معنا|رقم|هو)){0,2} (\d(?: ?\d){5,})\b/u', $numbers, $local);
            $phones[0] = [...$phones[0], ...$local[1]];
        }
        preg_match_all(self::ADDRESS, $sentence, $addresses);

        return array_any($phones[0], fn (string $phone): bool => ! $this->repeatsPhone($phone))
            || array_any($addresses[0], fn (string $address): bool => $this->aboutProducts || (! $this->isOurs($address) && preg_match(self::NO_ADDRESS, $address) === 0
                && array_all($this->said, fn (string $words): bool => str_contains($address, '/') || mb_stripos($words, $address) === false)));
    }

    /** A local number is not the customer's just because their number ends with it. */
    private function repeatsPhone(string $phone): bool
    {
        $digits = implode('', SearchText::fold($phone));
        foreach ($this->said as $message) {
            preg_match_all('/\b\d(?: ?\d){5,}\b/u', Amounts::withDigits(SearchText::fold($message)), $numbers);
            if (in_array($digits, str_replace(' ', '', $numbers[0]), true)) {
                return true;
            }
        }

        return false;
    }

    private function isOurs(string $address): bool
    {
        return $this->site !== null && $this->site === (parse_url($address, PHP_URL_HOST) ?? $address);
    }

    /** @param  list<string>  $words */
    private static function promisesDelivery(array $words): bool
    {
        $text = implode(' ', $words);
        if (! preg_match('/'.self::ARRIVAL.'/u', $text)) {
            return false;
        }

        // A refusal to guarantee one day says nothing about a promise after “but”.
        foreach (preg_split('/\b(?:but|و?لكن)\b/u', $text) as $part) {
            if (preg_match('/\b(?:cannot|cant|not|no|لا|لن|غير) (?:\w+ )?(?:'.self::COMMITMENT.'|'.self::ARRIVAL.')/u', $part)) {
                continue;
            }
            if (preg_match('/'.self::COMMITMENT.'/u', $part)) {
                return true;
            }
            // “If it arrives tomorrow” and “request delivery tomorrow” set no date.
            $assertion = preg_replace('/\b(?:(?:if|whether|اذا)(?: (?!will\b)\w+){0,2}|request) '.self::ARRIVAL.'/u', '', $part);
            if (preg_match('/'.self::ARRIVAL.'.*'.self::DAY.'/u', $assertion)) {
                return true;
            }
            if (preg_match('/\b(?:will|س[يت]صل\p{L}*|سنوصل\p{L}*)\b/u', $part)
                && preg_match('/\b\d+ (?:days?|يوم\p{L}*|ايام)\b/u', Amounts::withDigits(explode(' ', $part)))) {
                return true;
            }
        }

        return false;
    }

    /** @param  list<string>  $words */
    private function tellsTheStock(string $sentence, array $words): bool
    {
        $available = self::has(self::AVAILABLE, $words);
        if ($this->soldOut && $available && (! self::has(self::NOT, $words) || self::has(self::STILL, $words))) {
            return true;
        }
        $text = implode(' ', $words);
        $left = self::has(self::LEFT, $words);
        if ($this->aboutProducts && preg_match(self::LAST_ONE, $text)) {
            return true;
        }
        if (! $left && ! $available && ! preg_match('/\b(?:لدينا|عندنا|we have)\b/u', $text)) {
            return false;
        }
        if (! array_any(Amounts::in($sentence), fn (array $amount): bool => $amount['money'] === null && ! $amount['measured']
            && ! $amount['period'] && (! $amount['price'] || $amount['counted']))) {
            return false;
        }
        if ($this->aboutProducts && $left) {
            return true;
        }

        // A count next to availability, not a feature like “a set of six cups” or “available in two sizes”.
        $numbered = Amounts::withDigits($words);

        return preg_match('/\b(?:[وف]?(?:متوفر|متاح|موجود|[يت]توفر|بقي|تبقي)\p{L}*|available)(?: (?:لدينا|عندنا|منه|منها|only))? \d+'
            .'|\b(?:لدينا|عندنا|we have) \d+ (?:قطع\p{L}*|حبات|pieces?|units?)\b'
            .'|(?<!whether )(?<!of )(?<!من )\b\d+(?! (?:shipping|sizes?|options?|payment|خيار\p{L}*)\b)(?: (?!within\b|ضمن\b)\p{L}+){0,2}'
            .'(?:(?: are| is)? (?:available|left|remaining|متوفر\p{L}*|متاح\p{L}*|باقي\p{L}*)|(?: \p{L}+)? (?:in stock|في مخزون))\b/u', $numbered) === 1;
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

    /**
     * «ما ميزانيتك التقريبية؟» says nothing about a product. «تناسب ميزانيتك، أليس كذلك؟» does.
     *
     * @param  list<string>  $words
     */
    private static function asksForTheBudget(string $sentence, array $words): bool
    {
        return preg_match('/[؟?]\s*$/u', $sentence) === 1 && ! self::has(self::FITS, $words) && ! self::has(self::INSIDE, $words) && ! self::has(self::ABOVE, $words);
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
