<?php

namespace App\Services\assistant;

use App\Services\search\SearchText;

/**
 * The numbers of a text, in digits or spelled («خمسة وتسعون», «مية وخمسين», "ninety-five"), each with what
 * stands around it (#199). Arabic as people write it here, English, and both kinds of digits.
 */
final class Amounts
{
    private const DOLLAR = '/^(?:\$|دولار.*|dollars?|usd|bucks?)$/u';

    /** Every other money that a model or a customer could name. */
    private const OTHER_MONEY = '/^(?:[€£₺]|لير.*|ريال.*|درهم.*|دراهم|دينار.*|دنانير|جنيه.*|يورو|euros?|eur|pounds?|gbp|riyals?|sar|liras?|syp|tl|dirhams?|aed|dinars?)$/u';

    /** A number after one of these is a price, also without a currency. */
    private const PRICE_WORD = '/^[وبف]?(?:سعر.*|اسعار.*|ثمن.*|تكلف.*|كلف.*|يكلف.*|ميزاني.*|price[sd]?|pricing|costs?|costing|budgets?)$/u';

    /** How many words may stand between a price word and its number: «السعر يبدأ من 85». */
    private const REACH = 3;

    /** What is counted or measured, not paid. */
    private const PERIOD = '/^(?:يوم.*|ايام|ساع.*|دقيق.*|دقائق|دقايق|شهر.*|اشهر|شهور|سن[هوي].*|عام.*|اعوام|اسبوع.*|اسابيع|مر[هات]+|days?|hours?|minutes?|weeks?|months?|years?|times?)$/u';

    private const COUNTED = '/^(?:[%٪]|قطع.*|منتج.*|هدي.*|هدايا|خيار.*|طلب.*|صور.*|صندوق.*|صناديق|سم|سنتيمتر.*|مم|متر|كغ|pieces?|products?|gifts?|options?|orders?|photos?|boxes|cm|mm|kg)$/u';

    private const UNIT = '/^(?:سم|سنتي.*|مم|ملم|متر|كغ|كيلو.*|cm|mm|kg|inch(?:es)?)$/u';

    /** Before a number that measures something: «طوله 40». */
    private const MEASURED = '/^[وبف]?(?:طول.*|عرض.*|ارتفاع.*|قطر.*|قياس.*|مقاس.*|عمق.*|وزن.*|length|width|height|diameter|size|depth|weight)$/u';

    /** Before a number that names something: «طلب رقم 31». */
    private const NUMBERED = '/^[وبف]?(?:رقم.*|number|no|order)$/u';

    private const SPELLED = [
        'واحد' => 1, 'واحده' => 1, 'اثنان' => 2, 'اثنين' => 2, 'اثنتان' => 2, 'اثنتين' => 2, 'تنين' => 2, 'تنتين' => 2,
        'ثلاث' => 3, 'ثلاثه' => 3, 'تلات' => 3, 'تلاته' => 3, 'تلت' => 3, 'اربع' => 4, 'اربعه' => 4, 'خمس' => 5, 'خمسه' => 5,
        'ست' => 6, 'سته' => 6, 'سبع' => 7, 'سبعه' => 7, 'ثمان' => 8, 'ثماني' => 8, 'ثمانيه' => 8, 'تمان' => 8, 'تماني' => 8, 'تمانيه' => 8, 'تمن' => 8,
        'تسع' => 9, 'تسعه' => 9, 'عشر' => 10, 'عشره' => 10,
        'عشرون' => 20, 'عشرين' => 20, 'ثلاثون' => 30, 'ثلاثين' => 30, 'تلاتين' => 30, 'اربعون' => 40, 'اربعين' => 40, 'خمسون' => 50, 'خمسين' => 50,
        'ستون' => 60, 'ستين' => 60, 'سبعون' => 70, 'سبعين' => 70, 'ثمانون' => 80, 'ثمانين' => 80, 'تمانين' => 80, 'تسعون' => 90, 'تسعين' => 90,
        'ميه' => 100, 'مايه' => 100, 'ميتان' => 200, 'ميتين' => 200, 'ميتي' => 200, 'مايتان' => 200, 'مايتين' => 200, 'مايتي' => 200, 'ميتا' => 200, 'مايتا' => 200,
        'الف' => 1000, 'الاف' => 1000, 'الفا' => 1000, 'مليون' => 1_000_000, 'ملايين' => 1_000_000,
        'one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7, 'eight' => 8, 'nine' => 9, 'ten' => 10,
        'eleven' => 11, 'twelve' => 12, 'thirteen' => 13, 'fourteen' => 14, 'fifteen' => 15, 'sixteen' => 16, 'seventeen' => 17, 'eighteen' => 18, 'nineteen' => 19,
        'twenty' => 20, 'thirty' => 30, 'forty' => 40, 'fifty' => 50, 'sixty' => 60, 'seventy' => 70, 'eighty' => 80, 'ninety' => 90,
        'hundred' => 100, 'thousand' => 1000, 'million' => 1_000_000,
    ];

    /** The beginnings of «ثلاثمئة» and «خمسطعش». */
    private const UNITS = ['ثلاث' => 3, 'تلات' => 3, 'تلت' => 3, 'اربع' => 4, 'خمس' => 5, 'ست' => 6, 'سبع' => 7, 'ثماني' => 8, 'ثمان' => 8, 'تمان' => 8, 'تمن' => 8, 'تسع' => 9, 'اثنا' => 2, 'اثني' => 2, 'اتن' => 2, 'اطن' => 2, 'احد' => 1, 'حد' => 1];

    /**
     * `price`: a price word stands before it. `for`: «بـ 40». `counted`: it counts, measures or numbers something, and
     * `measured` says that it is a size or a weight.
     *
     * @return list<array{value: float, money: 'dollar'|'other'|null, spelled: bool, price: bool, for: bool, counted: bool, measured: bool, period: bool}>
     */
    public static function in(string $text): array
    {
        $tokens = self::tokens($text);
        $amounts = [];
        for ($at = 0; $at < count($tokens); $at++) {
            if ($tokens[$at]['value'] === null) {
                continue;
            }
            [$value, $end] = self::whole($tokens, $at);
            $before = $tokens[$at - 1]['word'] ?? '';
            $after = $tokens[$end + 1]['word'] ?? '';
            // In «3 هدايا، $95» and "50 $95" the sign belongs to the number that follows it.
            $signOfTheNext = $after === '$' && ($tokens[$end + 2]['value'] ?? null) !== null;
            $beside = [$signOfTheNext ? '' : $after, $before];
            $isMeasured = preg_match(self::UNIT, $after) === 1 || preg_match(self::MEASURED, $before) === 1;
            $period = preg_match(self::PERIOD, $after) === 1;
            $amounts[] = [
                'value' => $value,
                'money' => match (true) {
                    preg_grep(self::OTHER_MONEY, $beside) !== [] => 'other',
                    preg_grep(self::DOLLAR, $beside) !== [] => 'dollar',
                    default => null,
                },
                'spelled' => $tokens[$at]['spelled'],
                'price' => preg_grep(self::PRICE_WORD, array_column(array_slice($tokens, max(0, $at - self::REACH), min($at, self::REACH)), 'word')) !== [],
                'for' => $before === 'ب' || $tokens[$at]['for'],
                // «تُرد تكلفة الشحن مرة واحدة»: a lone «واحدة» counts the word before it.
                'counted' => $isMeasured || $period || preg_match(self::COUNTED, $after) === 1 || preg_match(self::NUMBERED, $before) === 1
                    || ($value === 1.0 && $tokens[$at]['spelled'] && ! $tokens[$at]['for'] && $before !== 'ب'),
                'measured' => $isMeasured,
                'period' => $period,
            ];
            $at = $end;
        }

        return $amounts;
    }

    /**
     * Keep each number word separate for patterns over counts and sequences like “one two three”.
     *
     * @param  list<string>  $words  folded by SearchText
     */
    public static function withDigits(array $words): string
    {
        return implode(' ', array_map(function (string $word): string {
            if ($word === 'zero' || $word === 'صفر') {
                return '0';
            }

            return (string) (self::spelled($word)[0] ?? $word);
        }, $words));
    }

    /** Whether any money is named, with a number or without. */
    public static function namesMoney(string $text): bool
    {
        $words = array_column(self::tokens($text), 'word');

        return preg_grep(self::DOLLAR, $words) !== [] || preg_grep(self::OTHER_MONEY, $words) !== [];
    }

    /** @return list<array{word: string, value: float|null, spelled: bool, joined: bool, for: bool}> */
    private static function tokens(string $text): array
    {
        $text = (string) preg_replace(['/ر\s?\.\s?س\b\.?/u', '/ل\s?\.\s?س\b\.?/u'], [' ريال ', ' ليرة '], mb_scrub($text));
        $text = strtr($text, ['٬' => ',', '٫' => '.', ...self::digits()]);
        preg_match_all('/\d+(?:[.,]\d+)*|\p{L}[\p{L}\p{M}ـ]*|[$€£₺%٪]/u', $text, $found);

        return array_map(function (string $token): array {
            if (preg_match('/^\d/', $token) === 1) {
                return ['word' => '', 'value' => (float) preg_replace('/,(?=\d{3}(?:\D|$))/', '', $token), 'spelled' => false, 'joined' => false, 'for' => false];
            }
            $word = preg_match('/^\p{L}/u', $token) === 1 ? (SearchText::fold($token)[0] ?? '') : $token;
            [$value, $joined] = preg_match('/^و?[أا]لف[يا]ن?$/u', $token) === 1 ? [2000, str_starts_with($token, 'و')] : self::spelled($word);

            return ['word' => $word, 'value' => $value, 'spelled' => true, 'joined' => $joined, 'for' => $value !== null && preg_match('/^و?ب/u', $word) === 1];
        }, $found[0]);
    }

    /** @return array{float|null, bool} what a word counts, and whether an «و» on it joins it to the number before */
    private static function spelled(string $word): array
    {
        foreach (['' => false, 'و' => true, 'ب' => false, 'ل' => false] as $prefix => $joins) {
            if ($prefix !== '' && ! str_starts_with($word, $prefix)) {
                continue;
            }
            $rest = mb_substr($word, mb_strlen($prefix));
            if (isset(self::SPELLED[$rest])) {
                return [(float) self::SPELLED[$rest], $joins];
            }
            if (preg_match('/^('.implode('|', array_keys(self::UNITS)).')(?:(ميه|مايه)|ا?[تط]?ع?ش(?:ر)?)$/u', $rest, $parts) === 1) {
                $unit = self::UNITS[$parts[1]];

                return [(float) (isset($parts[2]) ? $unit * 100 : $unit + 10), $joins];
            }
        }

        return [null, false];
    }

    /**
     * Puts the words of one number together, from the one at $at.
     *
     * @param  list<array{word: string, value: float|null, spelled: bool, joined: bool, for: bool}>  $tokens
     * @return array{float, int} the number, and where it ends
     */
    private static function whole(array $tokens, int $at): array
    {
        $sum = 0.0;
        $part = $last = (float) $tokens[$at]['value'];
        while (true) {
            $link = in_array($tokens[$at + 1]['word'] ?? '', ['و', 'and'], true) ? 1 : 0;
            $next = $tokens[$at + 1 + $link] ?? null;
            if ($next === null || $next['value'] === null || ! $next['spelled']) {
                break;
            }
            $value = $next['value'];
            $joined = $link === 1 || $next['joined'];
            if ($value === 1000.0 && ! $joined) {
                $sum += $part * 1000;
                $part = 0.0;
            } elseif (! $tokens[$at]['spelled']) {
                break;
            } elseif ($value === 100.0 && $last < 10 && ! $joined) {
                $part += $last * 99;
            } elseif (self::size($value) !== self::size($last) && ($joined || $value < $last || ($value === 10.0 && $last < 10))) {
                $part += $value;
            } else {
                break;
            }
            $last = $value;
            $at += 1 + $link;
        }

        return [$sum + $part, $at];
    }

    /** Units, tens, hundreds: «خمسين وستين» are two numbers, «خمسة وستين» is one. */
    private static function size(float $value): int
    {
        return strlen((string) (int) $value);
    }

    /** @return array<string, string> the digits of Arabic and Persian keyboards, as codes: no source holds them (ADR 0037) */
    private static function digits(): array
    {
        $digits = [];
        foreach ([0x0660, 0x06F0] as $zero) {
            for ($digit = 0; $digit < 10; $digit++) {
                $digits[mb_chr($zero + $digit)] = (string) $digit;
            }
        }

        return $digits;
    }
}
