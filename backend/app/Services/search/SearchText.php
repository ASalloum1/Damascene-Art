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
        // The digits of Arabic and Persian keyboards, as codes: no source holds them (ADR 0037).
        "\u{0660}" => '0', "\u{0661}" => '1', "\u{0662}" => '2', "\u{0663}" => '3', "\u{0664}" => '4', "\u{0665}" => '5', "\u{0666}" => '6', "\u{0667}" => '7', "\u{0668}" => '8', "\u{0669}" => '9',
        "\u{06F0}" => '0', "\u{06F1}" => '1', "\u{06F2}" => '2', "\u{06F3}" => '3', "\u{06F4}" => '4', "\u{06F5}" => '5', "\u{06F6}" => '6', "\u{06F7}" => '7', "\u{06F8}" => '8', "\u{06F9}" => '9',
    ];

    /** @return list<string> the words of a name, in order, each without a plural's end */
    public static function words(string $text): array
    {
        return array_map(self::singular(...), self::fold($text));
    }

    /** @return list<string> the words to look for, as typed, without the ones that only link others */
    public static function typed(string $text): array
    {
        $linking = self::fold(implode(' ', config('product_search.linking_words')));
        $words = array_diff(self::fold(mb_substr(mb_scrub($text), 0, self::TYPED_LETTERS)), $linking);
        // One letter beside other words begins too many names: the «t» of «t-shirt» is no tray.
        $words = array_filter($words, fn (string $word): bool => preg_match('/^\p{L}$/u', $word) === 0) ?: $words;

        return array_slice(array_values(array_unique($words)), 0, self::TYPED_WORDS);
    }

    /** @return list<string> the words with one spelling for each letter, without «ال» (also after و and ب, and as «لل») */
    public static function fold(string $text): array
    {
        // Taking the marks off أ إ آ ؤ ئ é leaves ا ا ا و ي e.
        $letters = Normalizer::normalize(mb_scrub($text), Normalizer::FORM_KD) ?: '';
        $letters = strtr((string) preg_replace('/\p{M}+/u', '', $letters), self::LETTERS);
        preg_match_all('/\p{L}+|\p{N}+/u', mb_strtolower($letters), $words);

        return (array) preg_replace('/^(?:و?ب?ال|و?لل)(?=.{3})/u', '', $words[0]);
    }

    /** A folded word without the plural's end that «ات» and an English `s` are. */
    public static function singular(string $word): string
    {
        return (string) preg_replace(
            ['/(?<=.{3})ات$/u', '/(?<=[a-z]{2})ies$/', '/(?<=ss|sh|ch|x|z)es$/', '/(?<=[a-z]{2}[^sui])s$/'],
            ['ه', 'y', '', ''],
            $word,
            1,
        );
    }
}
