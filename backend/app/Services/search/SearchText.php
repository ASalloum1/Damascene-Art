<?php

namespace App\Services\search;

use Normalizer;

/**
 * The words of a text as the product search compares them (ADR 0062). Names and typed words go
 * through the same steps, so two spellings of one word become the same word: letters that people
 * swap (أ إ آ ا, ة ه, ى ي), vowel signs, both kinds of digits, «ال» and the plurals that only
 * change a word's end.
 */
final class SearchText
{
    /** A search is a few words: what stands after this many letters is not read. */
    private const TYPED_LETTERS = 200;

    /** The engine reads the first ten words of a search only. */
    private const TYPED_WORDS = 10;

    /** What taking a letter's marks away does not reach, and the letters of a Persian keyboard. */
    private const LETTERS = [
        'ٱ' => 'ا', 'ى' => 'ي', 'ة' => 'ه', 'ء' => '', 'ـ' => '',
        'ک' => 'ك', 'ی' => 'ي', 'گ' => 'ك', 'ڤ' => 'ف', 'پ' => 'ب', 'چ' => 'ج',
        "'" => '', '’' => '',
        '٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9',
        '۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4', '۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9',
    ];

    /** @return list<string> the words of a name, in order */
    public static function words(string $text): array
    {
        return array_map(self::bare(...), self::fold($text));
    }

    /** @return list<string> the words to look for, without the ones that only link others */
    public static function typed(string $text): array
    {
        $linking = self::words(implode(' ', config('product_search.linking_words')));
        $words = array_diff(self::words(mb_substr(mb_scrub($text), 0, self::TYPED_LETTERS)), $linking);

        return array_slice(array_values(array_unique($words)), 0, self::TYPED_WORDS);
    }

    /** @return list<string> the words with one spelling for each letter, «ال» and plurals left on */
    public static function fold(string $text): array
    {
        // Taking the marks off أ إ آ ؤ ئ é leaves ا ا ا و ي e.
        $letters = Normalizer::normalize(mb_scrub($text), Normalizer::FORM_KD) ?: '';
        $letters = strtr((string) preg_replace('/\p{M}+/u', '', $letters), self::LETTERS);
        preg_match_all('/\p{L}+|\p{N}+/u', mb_strtolower($letters), $words);

        return $words[0];
    }

    /** A folded word without «ال» (also after و and ب, and as «لل») and without a plural's end. */
    private static function bare(string $word): string
    {
        $word = (string) preg_replace('/^(?:و?ب?ال|و?لل)(?=.{3})/u', '', $word);

        return (string) preg_replace(
            ['/(?<=.{3})ات$/u', '/(?<=[a-z]{2})ies$/', '/(?<=ss|sh|ch|x|z)es$/', '/(?<=[a-z]{2}[^sui])s$/'],
            ['ه', 'y', '', ''],
            $word,
            1,
        );
    }
}
