<?php

namespace App\Services\assistant;

use App\Services\search\SearchText;
use App\Support\Lettering;

/**
 * What the store's owner settled about the products (2026-12-28), and a model believes otherwise (#199): some products
 * have natural shell and some artificial, no name or logo can be put on painted tile, and the woods are five. The
 * shop's data does not say which shell or which wood a product has. So a sentence of ours answers who asks
 * (lang/{ar,en}/assistant.php), and what a model says of it goes, also when it would be right. When nobody asked, only
 * a wrong claim goes: the store's own texts say it right.
 */
final class OwnerFacts
{
    // The words are folded (SearchText::fold): without «ال», and with ه for ة, ي for ى and و for ؤ.

    private const SHELL = '/صدف|اصداف|لولو|^(?:shells?|pearl|nacre)$/u';

    private const KIND = 'طبيعي\p{L}*|حقيقي\p{L}*|اصلي\p{L}*|صناعي\p{L}*|اصطناعي\p{L}*|مقلد\p{L}*|تقليد\p{L}*|بلاستيك\p{L}*|natural|real|genuine|authentic|artificial|synthetic|imitation|fake|plastic';

    /** «القطن الطبيعي» and "natural light" stand in the advice on cleaning. */
    private const OF_SOMETHING_ELSE = '/\b(?:\p{L}{0,2}قطن\p{L}*|\p{L}{0,4}ضو|\p{L}{0,2}اضاءه|اناره|\p{L}?جلد|\p{L}?زيت|\p{L}?شمع|شكل\p{L}*|لون\p{L}*|الوان\p{L}*|حجم\p{L}*|لمعان\p{L}*|بريق\p{L}*|انحنا\p{L}*|تموج\p{L}*) (?:'.self::KIND.')|\b(?:natural|real|artificial) (?:colou?rs?|cotton|light|daylight|lighting|sunlight|leather|oils?|wax|time)\b/u';

    private const SHELL_WORD = '\p{L}{0,3}(?:صدف|اصداف|لولو)\p{L}*|shells?|pearl|nacre';

    /**
     * A sentence that says of the shell itself what it is. «لمعان الصدف الطبيعي» and "its natural glow" do not: most of what
     * the store writes on looking after shell has such a word in it.
     */
    private const SAYS_THE_KIND = '/\b(?:'.self::SHELL_WORD.')(?: (?:هو|هي|كله|كلها|كلو|عندنا|عنا|لدينا|هنا|هذا|هذه|بحري\p{L}*|نهري\p{L}*|مستخدم\p{L}*|مستعمل\p{L}*|الذي|نستخدم\p{L}*|في \p{L}+(?: \p{L}+)?|غير|ليس|من|نوع\p{L}*|100)){0,5} (?:'.self::KIND.')\b'
        // After removing «طبيعي» or "natural", «صدف لا صناعي» and "shell instead of synthetic" still make the claim.
        .'|\b(?:'.self::SHELL_WORD.') (?:بدلا? من|و?لا|و?ليس|rather than|instead of|not) (?:'.self::ARTIFICIAL.')\b'
        // «مواد طبيعية مثل الصدف», «الصدف مادة طبيعية», "natural materials such as shell".
        .'|(?=.*\b(?:'.self::SHELL_WORD.')\b).*(?:\b\p{L}?(?:ماده|مواد\p{L}*)(?: \p{L}+)? (?:'.self::KIND.')|\b(?:natural|real|genuine|authentic|raw natural) (?:\w+ )?materials?\b'
        // What the store never uses instead says what it uses.
        .'|\b\p{L}{0,2}(?:بديل\p{L}*|بدائل|بدايل)(?: \p{L}+)? (?:مصنعه|'.self::KIND.')|\b(?:synthetic|plastic|artificial|imitation|fake)(?: \w+){0,3} (?:substitutes?|alternatives?|shells?|ones?|pearl|nacre)\b)'
        .'|\b(?:shells?|pearl|nacre)(?: \w+){0,5} (?:is|are|s)(?: \w+){0,2} (?:'.self::KIND.')(?= (?:and|or|not|rather than|instead of|but|never|shells?|mother|nacre|sea|river|abalone)\b|$)/u';

    private const NATURAL = '[وبفل]{0,2}(?:طبيعي\p{L}*|natural)';

    private const ARTIFICIAL = '[وبفل]{0,2}(?:صناعي\p{L}*|اصطناعي\p{L}*|artificial|synthetic)';

    /** Nothing else may stand between the two kinds: «الطبيعي ونرفض الصناعي» is a wrong claim. */
    private const AND_ALSO = '(?: (?:[وبف]{0,2}(?:في|بعض\p{L}*|اخر\p{L}*|صدف\p{L}*|منتج\p{L}*|قطع\p{L}*)|او|و|من|عن|or|and|from|in|with|some|others?|of|our|products?|pieces?|have|has|use|shells?))';

    /** «بعضها بصدف طبيعي وبعضها بصدف صناعي», "natural or artificial shell": as the owner settled it. */
    private const BOTH_KINDS = '/\b(?:'.self::NATURAL.self::AND_ALSO.'{0,7} '.self::ARTIFICIAL.'|'.self::ARTIFICIAL.self::AND_ALSO.'{0,7} '.self::NATURAL.')\b/u';

    /** «شو نوع الصدف؟» */
    private const WHICH_SHELL = '/\b(?:اي|انو|(?:شو|ايش|ما|ما هو|ما هي) (?:نوع|انواع))(?: من)? \p{L}{0,3}(?:صدف|اصداف|لولو)\p{L}*|\b\p{L}{0,3}(?:صدف|لولو)\p{L}* (?:شو|ايش|ما) نوع\p{L}*|\b(?:what|which)(?: (?:kind|type|sort)s?(?: of)?)? (?:shells?|pearl|nacre|mother)\b/u';

    private const TILE = '/قيشان|خزف|سيراميك|بورسل|^(?:tiles?|ceramics?|porcelain|faience)$/u';

    /** A method for lettering, as distinct from the description of an engraved coffee set. */
    private const METHOD = '/\b(?:(?:كيف|شلون) (?:[بتني]*كتب|[تي]تم|[بتني]*نفذ|كتابه)\p{L}*|طريقه|ليزر|يدوي\p{L}*|بيد|[نت](?:حفر|نقش|طبع)\p{L}*|how (?:do you|is|are|will)|method|laser|by hand|hand engrav\w*|we (?:use|engrav\w*|etch\w*|print\w*))\b/u';

    /**
     * To put words on a product. «عليها كتابة عربية» and «منقوش» only describe one that has them already, and
     * craftsmen who «يحفرون الخشب» write nothing.
     */
    private const TO_WRITE = '\b[وفبل]?(?:[انتي]{1,2}(?:كتب|حفر(?!ون خشب(?! قيشان))|نقش|طبع)\p{L}*|شعار\p{L}*|لو[غجق]و\p{L}*|write|engrav\p{L}*|personali\p{L}*|print|logos?|initials)\b';

    private const NAME_ON_IT = '\b[وفبل]?(?:اسم(?! (?:الله|مكتوب))\p{L}*|اسماء|names?)\b.*\b[وف]?(?:علي\p{L}{0,2}|on)\b|\b[وف]?(?:علي\p{L}{0,2}|on|put|add|كتابه|[انتي]?(?:ضع|حط|ضيف)\p{L}*)\b.*\b[وفبل]?(?:اسم(?! (?:الله|مكتوب))\p{L}*|اسماء|names?)\b';

    /** «يمكن وضع كتابة على القيشاني» offers it as well. */
    private const OFFERS_WRITING = '\b(?:[يت]?مكن\p{L}*|نقدر|نستطيع|can|could)\b.*\b[وفبل]?(?:كتاب[هت]\p{L}*|عبار\p{L}*|writing|text|words)\b';

    /** «يمكن حفر القيشاني», «ممكن النقش عليه؟». «بنقش نباتي» and «تنظيف النقش» do not offer it. */
    private const CAN_ENGRAVE = '\b(?:[يت]?مكن\p{L}*|ممكن|فيك\p{L}?|فينا|فيني|[امنب]?[نت]?قدر\p{L}*|[نت]ستطيع\p{L}*|\p{L}{0,2}صير)(?: (?:\p{L}{0,2}عمل\p{L}*|اجراء|اضافه|وضع))? [وفل]?(?:حفر|نقش|كتابه|طباعه|طبع)\b';

    /** «لا يمكن نقش القيشاني», "tiles cannot be engraved". «لا مشكلة، نكتب اسمك» offers it. */
    private const NO_WRITING = '/\b(?:لا|لن|ما) \p{L}{0,3}(?:مكن|قدر|ستطيع|صير|كتب|حفر|نقش|طبع)\p{L}*|\bغير ممكن|\b(?:cannot|cant|not|dont)(?: \w+){0,2} (?:engrav\w*|writ\w*|print\w*|put|add\w*|personali\w*)\b/u';

    /** What is left of such a sentence offers it after all: «ونكتب الاسم عليه بالريشة». «لكن يمكن على الخشب» does not. */
    private const STILL_WRITES = '/(?:\b[وف]?[نت](?:كتب|حفر|نقش|طبع|رسم|خط|ضيف|ضع)\p{L}*|\b[وف]?(?:[يت]?مكن\p{L}*|نقدر|نستطيع)(?: \S+){0,2} \p{L}?(?:كتاب|طباع|طبع|حفر|نقش|رسم|اضاف|وضع|خط)\p{L}*|\b(?:can|could|will|may|we)(?: \w+){0,2} (?:engrav|writ|print|paint|draw|put|add)\w*)(?!.*(?:خشب|نحاس|\b(?:wood\w*|copper|brass)\b))/u';

    /** «فيني اكتب اسم بنتي عليها؟», on the page of a product or under one. */
    private const THIS_ONE = '/\b(?:علي(?:ه|ها)|في(?:ه|ها)|ه(?:ذا|ذه|اد|اي|ي|و)|it|this|these)\b/u';

    private const METAL = '/نحاس|\b(?:copper|brass)\b/u';

    private const LETTERING = '/\b(?:[وبل]?اسم\p{L}*|[بتني]*كتب\p{L}*|كتاب[هت]\p{L}*|شعار\p{L}*|names?|writing|lettering|logos?|text|write)\b/u';

    /** The method belongs to wood alone in “on wood by laser, or on brass”. Keep checking the rest. */
    private const WOOD_METHOD = '/\b(?:(?:on wood|wood (?:with|in) shell or) (?:by )?laser(?: work)?|laser lettering on wood(?! (?:and|or) (?:on )?(?:brass|copper))|(?:[وف]?علي خشب|خشب صدف او) ليزر)\b/u';

    /** By the word for it. The first five are the store's, and no other is. */
    private const WOODS = [
        'زان' => 'beech', 'ورد' => 'rosewood', 'ليمون' => 'lemon', 'جوز' => 'walnut', 'زيتون' => 'olive',
        'beech' => 'beech', 'rosewood' => 'rosewood', 'lemon' => 'lemon', 'lemonwood' => 'lemon', 'walnut' => 'walnut', 'olive' => 'olive', 'olivewood' => 'olive',
        'بلوط' => 'oak', 'سنديان' => 'oak', 'صنوبر' => 'pine', 'مشمش' => 'apricot', 'كرز' => 'cherry', 'سرو' => 'cypress', 'ساج' => 'teak', 'تيك' => 'teak',
        'ابنوس' => 'ebony', 'ماهوغني' => 'mahogany', 'ماهوجني' => 'mahogany', 'توت' => 'mulberry', 'صندل' => 'sandalwood', 'حور' => 'poplar', 'كستنا' => 'chestnut',
        'oak' => 'oak', 'pine' => 'pine', 'apricot' => 'apricot', 'cherry' => 'cherry', 'cypress' => 'cypress', 'teak' => 'teak',
        'ebony' => 'ebony', 'mahogany' => 'mahogany', 'mulberry' => 'mulberry', 'sandalwood' => 'sandalwood', 'maple' => 'maple', 'poplar' => 'poplar', 'chestnut' => 'chestnut',
    ];

    /** With the wood that it is about: «خشب المشمش ليس من أخشابنا», «لا نستخدم البلوط ولا الصنوبر», "ebony is outside our range". */
    private const NOT_OURS = '/(?:\S+ ){1,2}ليس\p{L}* من \p{L}?(?:خشب|اخشاب)\p{L}*|\bلا نستخدم\p{L}*(?: \p{L}?خشب)? \S+(?: (?:او|ولا) \S+)*|\w+(?: wood)? is(?: \w+){0,3} outside our (?:\w+ )?range\b|\b(?:(?:do not|dont) (?:use|have|offer|work with)|exclude) \w+(?: wood)?(?: (?:or|nor) \w+(?: wood)?)*/u';

    private const OF_THE_STORE = ['beech', 'rosewood', 'lemon', 'walnut', 'olive'];

    /** These mean a wood without the word «خشب» beside them. «باقة من الورد» and "an olive tone" do not. */
    private const ALWAYS_A_WOOD = 'زان|جوز|بلوط|سنديان|صنوبر|ساج|ابنوس|ماهوغني|ماهوجني|beech|rosewood|lemonwood|walnut|olivewood|oak|teak|ebony|mahogany|sandalwood';

    private const WHICH_WOOD = '/\b(?:اي|انو|شو|ايش|ما|ما هو|ما هي)(?: (?:نوع|انواع)(?: من)?)? \p{L}{0,3}(?:خشب|اخشاب)\p{L}*|\b\p{L}{0,3}خشب\p{L}* (?:شو|ايش|ما) (?:نوع|هو)|\b(?:what|which)(?: (?:kind|type|sort)s?(?: of)?)? woods?\b/u';

    /** Before the name of a wood: «هاد خشب جوز؟», «عندكم شي من السنديان؟», "Is it olive wood?". */
    private const IS_IT = '(?:ها[ديهض]|ها[ذد]ا|هذا|هذه|(?<!ما )هو|(?<!ما )هي|عندكم|عندكن|لديكم|[بت]{0,2}ستخدمو\p{L}*|[بت]{0,2}ستعملو\p{L}*|\p{L}?مصنوع\p{L}*|هل \S+|خشب(?:ه|ها|و)|is it|is this|are they|are these|do you (?:use|have|sell)|made (?:of|from|out of))';

    /** Why the store likes walnut, how to look after it, what a table at home needs: that is no question about a product's wood. */
    private const ABOUT_WOOD = '/\b(?:لماذا|ليش|كيف|شلون|دور|فاي?ده|فرق|اختيار|اختار|طلب|عندي|[انتي]{0,2}(?:نظف|رمم|صلح|لمع)\p{L}*|why|how|role|benefits?|difference|choose|commission|request|clean\p{L}*|restor\p{L}*|repair\p{L}*|polish\p{L}*)\b/u';

    /**
     * Which of them the customer asks about, in the order in which they are answered.
     *
     * @return list<'shell'|'tile'|'metal'|'wood'>
     */
    public static function asked(Question $question): array
    {
        $words = SearchText::fold($question->message);
        $text = implode(' ', $words);
        $shown = $question->meantLast();
        $inView = $question->page ?? (count($shown) === 1 ? $shown[0] : null);
        $isAboutTile = self::has(self::TILE, $words) || ($inView?->isTile() === true && preg_match(self::THIS_ONE, $text) === 1);
        $followUp = self::followUp($question, $words, $text);

        return array_keys(array_filter([
            'shell' => $followUp === 'shell' || self::withoutKindOfShell($question->message) !== $question->message
                || preg_match(self::WHICH_SHELL, $text) === 1
                || preg_match('/\b(?:'.self::SHELL_WORD.')(?: \S+){0,6} \p{L}?(?:'.self::KIND.')\b|(?:^(?:هل )?|\b(?=[a-z]))(?:'.self::KIND.')(?: \S+)? (?:'.self::SHELL_WORD.')\b/u', self::withoutSomethingElse($text)) === 1
                || (preg_match('/\b(?:'.self::KIND.') (?:ولا|او|ام|or) (?:'.self::KIND.')/u', self::withoutSomethingElse($text)) === 1 && ! self::has(self::TILE, $words)),
            'tile' => $followUp === 'tile' || ($isAboutTile && self::putsWordsOn($text)),
            'metal' => $followUp === 'metal' || self::metalLettering($text, $inView?->lettering === Lettering::NO_SHELL && preg_match(self::THIS_ONE, $text) === 1),
            'wood' => $followUp === 'wood' || (preg_match(self::ABOUT_WOOD, $text) !== 1 && (preg_match(self::WHICH_WOOD, $text) === 1
                || preg_match('/\b(?:'.self::IS_IT.'(?: \S+){0,2} |(?:'.self::names().') (?:ولا|او|ام|or) )(?:'.self::ALWAYS_A_WOOD.'|(?<=\bخشب |خشبه |خشبها |خشبو )(?:'.self::names().')|(?:'.self::names().') wood)\b/u', $text) === 1)),
        ]));
    }

    /**
     * A bare question like «طبيعي؟» can take its subject from the last exchange only.
     *
     * @param  list<string>  $words
     */
    private static function followUp(Question $question, array $words, string $text): ?string
    {
        if ($question->history === [] || count($words) > 6) {
            return null;
        }
        $last = array_slice($question->history, array_last($question->history)['role'] === 'assistant' ? -2 : -1);
        $previous = SearchText::fold(implode(' ', array_column($last, 'content')));
        $topic = implode(' ', $previous);

        return match (true) {
            self::has(self::SHELL, $previous) && preg_match('/^(?:هل )?(?:هو |هي |is it |is this |are they )?(?:'.self::KIND.')$/u', $text) === 1 => 'shell',
            self::has(self::TILE, $previous) && preg_match(self::THIS_ONE, (string) array_last($words)) && self::putsWordsOn($text) => 'tile',
            preg_match(self::METAL, $topic) && preg_match(self::LETTERING, $topic) && preg_match('/^(?:by )?(?:laser|hand|ليزر|يدوي\p{L}*)$/u', $text) => 'metal',
            preg_match('/خشب|\bwood\b/u', $topic) && preg_match('/^(?:(?:شو|ما|ايش) نوع\p{L}*|what (?:kind|type))$/u', $text) => 'wood',
            default => null,
        };
    }

    /**
     * Which of them a sentence of a model speaks of.
     *
     * @param  list<string>  $words  of the sentence
     * @param  list<string>  $asked  what the customer asked about: then «كل موادنا طبيعية» speaks of the shell
     * @param  list<string>|null  $woodsInTexts  the woods that the texts of the products shown name; null in an answer that shows none
     * @return 'shell'|'tile'|'metal'|'wood'|null
     */
    public static function spokenOf(array $words, array $asked = [], ?array $woodsInTexts = null): ?string
    {
        $text = implode(' ', $words);
        $askedAboutWood = in_array('wood', $asked, true);
        $allowedWoods = $woodsInTexts === null ? ($askedAboutWood ? [] : self::OF_THE_STORE) : self::supportedWoods($woodsInTexts);

        return match (true) {
            in_array('shell', $asked, true) ? self::namesTheKind($text) : self::saysTheKind($text) => 'shell',
            self::putsWordsOn($text) && (in_array('tile', $asked, true) || (self::has(self::TILE, $words) && ! self::deniesWriting($text))) => 'tile',
            in_array('metal', $asked, true) ? preg_match(self::METHOD, $text) === 1 : self::metalLettering($text) => 'metal',
            array_diff(self::woods($askedAboutWood ? $words : self::withoutDeniedWoods($text)), $allowedWoods) !== [] => 'wood',
            default => null,
        };
    }

    /**
     * Takes «طبيعي» off the shell, where the sentence can stand without it: «الصدف الطبيعي لا يحب العطور» is good advice.
     * After «الصدف طبيعي» nothing would be left, so that one stays for the check, and so does one that names both kinds.
     */
    public static function withoutKindOfShell(string $sentence): string
    {
        if (self::namesBothKinds(implode(' ', SearchText::fold($sentence)))) {
            return $sentence;
        }
        $shell = '(?:صدف|أصداف|لؤلؤ)\p{M}*';
        $kind = '(?:طبيعي|أصلي|اصلي|حقيقي)\p{M}*(?:ة|ات|ا)?\p{M}*(?:\s+(?:ال)?(?:خالص|نقي)\p{L}*)?(?:\s+بنسبة)?(?:\s*\d+\s*[%٪])?(?!\p{L})';
        // «الصدف البحري والنهري الطبيعي»
        $which = '(?:\s+و?(?:ال)?(?:بحري|نهري|دمشقي|سوري|أبيض|ملو\p{M}*ن)\p{M}*ة?\p{M}*){0,3}';
        $text = (string) preg_replace([
            "/((?<!\p{L})(?:[وفبك]{0,2}ال|و?لل)$shell$which)\s+ال$kind/u",
            "/((?<!\p{L})[وفبكل]{0,2}$shell(?:ا\p{M}*)?$which)\s+$kind/u",
        ], '$1', $sentence);

        return (string) preg_replace_callback(
            '/\b(?:100% |purely |pure )?(natural|genuine|real|authentic),? (?=(?:(?!of |with )[\w-]+,? ){0,3}?(?:shells?|mother[- ]of[- ]pearl|nacre)\b)(\w)/iu',
            fn (array $found): string => ctype_upper($found[0][0]) ? ucfirst($found[2]) : $found[2],
            $text,
        );
    }

    /** Whether somebody wants a name, words or a logo on a product. */
    public static function asksForWordsOn(string $text): bool
    {
        return self::putsWordsOn(implode(' ', SearchText::fold($text)));
    }

    /** @return list<string> */
    public static function woodsIn(string $text): array
    {
        return self::woods(SearchText::fold($text));
    }

    /**
     * A product description can narrow the owner's list, never extend it.
     *
     * @param  list<string>  $woods
     * @return list<string>
     */
    public static function supportedWoods(array $woods): array
    {
        return array_values(array_intersect($woods, self::OF_THE_STORE));
    }

    private static function namesTheKind(string $text): bool
    {
        return preg_match('/\b[وبفل]{0,2}(?:'.self::KIND.')\b/u', self::withoutSomethingElse($text)) === 1;
    }

    private static function namesBothKinds(string $text): bool
    {
        return preg_match(self::BOTH_KINDS, $text) === 1;
    }

    /** Beside both kinds nothing more may be said of one: «الصدف الطبيعي والصناعي مختلفان، وصدفنا طبيعي». */
    private static function saysTheKind(string $text): bool
    {
        return self::namesBothKinds($text)
            ? self::namesTheKind((string) preg_replace(self::BOTH_KINDS, ' ', $text))
            : preg_match(self::SAYS_THE_KIND, $text) === 1;
    }

    private static function metalLettering(string $text, bool $inView = false): bool
    {
        return (preg_match(self::METAL, $text) === 1 || ($inView && preg_match('/خشب|\bwood\w*\b/u', $text) !== 1))
            && preg_match(self::LETTERING, $text) === 1
            && preg_match(self::METHOD, (string) preg_replace(self::WOOD_METHOD, ' ', $text)) === 1;
    }

    private static function deniesWriting(string $text): bool
    {
        return preg_match(self::NO_WRITING, $text) === 1
            && preg_match(self::STILL_WRITES, (string) preg_replace(self::NO_WRITING, ' ', $text)) !== 1;
    }

    /** @return list<string> */
    private static function withoutDeniedWoods(string $text): array
    {
        return explode(' ', (string) preg_replace(self::NOT_OURS, ' ', $text));
    }

    private static function withoutSomethingElse(string $text): string
    {
        return (string) preg_replace(self::OF_SOMETHING_ELSE, ' ', $text);
    }

    private static function names(): string
    {
        return implode('|', array_keys(self::WOODS));
    }

    private static function putsWordsOn(string $text): bool
    {
        return preg_match('/'.self::TO_WRITE.'|'.self::NAME_ON_IT.'|'.self::OFFERS_WRITING.'|'.self::CAN_ENGRAVE.'/u', $text) === 1;
    }

    /**
     * «خشب الزان أو الجوز», «من السنديان», "walnut", "lemon and olive wood".
     *
     * @param  list<string>  $words
     * @return list<string>
     */
    private static function woods(array $words): array
    {
        $isEnglishWood = preg_grep('/^wood(?:s|en)?$/', $words) !== [];
        $isNamed = false;
        $woods = [];
        foreach ($words as $word) {
            $name = isset(self::WOODS[$word]) ? $word : (string) preg_replace('/^[وبفل]/u', '', $word);
            if (! isset(self::WOODS[$name])) {
                $isNamed = preg_match('/^\p{L}{0,3}خشب/u', $word) === 1 || ($isNamed && in_array($word, ['او', 'ام', 'ولا', 'من', 'و'], true));
            } elseif ($isNamed || ($isEnglishWood && preg_match('/^[a-z]/', $name) === 1) || preg_match('/^(?:'.self::ALWAYS_A_WOOD.')$/', $name) === 1) {
                $woods[] = self::WOODS[$name];
                $isNamed = true;
            }
        }

        return array_values(array_unique($woods));
    }

    /** @param  list<string>  $words */
    private static function has(string $pattern, array $words): bool
    {
        return preg_grep($pattern, $words) !== [];
    }
}
