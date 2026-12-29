<?php

namespace App\Services\assistant;

use App\Models\Product;
use App\Services\customers\CustomerPortalService;
use App\Services\search\SearchText;
use App\Support\Lettering;
use Normalizer;

/**
 * Offers a customer a picture of a product as they wish it (#199). The conversation agent says which product, and what
 * the customer has told already; here that is held against their own words, because a wrong letter would stand on the
 * product. The answer is one card with all the questions. Nothing here makes a picture or asks the scene service.
 */
final class PictureAgent implements Agent
{
    /**
     * How a customer names the letters and the way they are made (folded, SearchText::fold): what they did not name,
     * the model made up.
     */
    private const NAMED = [
        'naskh' => '/نسخ|naskh/u', 'ruqaa' => '/رقع|ruq/u', 'kufi' => '/كوف|kufi/u',
        'shell' => '/صدف|عرق لولو|shell|pearl/u', 'laser' => '/ليزر|حفر|محفور|laser|engrav/u',
    ];

    /** A change that puts something written on the product (folded). */
    private const WRITTEN = '/\b[وفبل]?(?:[انتي]?كتب\p{L}*|مكتوب\p{L}*|كتاب[هة]\p{L}*|اسم\p{L}*|شعار\p{L}*|لو[غجق]و\p{L}*|[انتي]?حفر\p{L}*|writ\p{L}*|names?|logos?|engrav\p{L}*|initials)\b/u';

    public function __construct(
        private readonly ProductFinder $finder,
        private readonly CustomerPortalService $shop,
    ) {}

    /** @param  array<string, string>  $details  `kind`, `product`, `text`, `hand`, `craft` and `wish`, as the model wrote them */
    public function answer(Question $question, string $language, array $details): Answer
    {
        $kind = in_array($details['kind'] ?? null, PictureCard::KINDS, true) ? $details['kind'] : 'change';
        $last = $question->lastPicture();
        $goesOn = $last !== null && ($last['kind'] === 'room') === ($kind === 'room');
        $named = trim($details['product'] ?? '');
        $products = $this->products($named, $question, $goesOn ? $last['product'] : null);
        if ($products === []) {
            return $named === ''
                ? new Answer(Sentences::say('picture.which', $language), asked: true)
                : new Answer(Sentences::say('picture.none', $language), weak: true);
        }

        $cardFor = function (array $products) use ($kind, $details, $question, $last, $goesOn): PictureCard {
            $chosen = count($products) === 1 ? $products[0] : null;
            // Another product than the one of the last card begins anew.
            $before = $goesOn && in_array($last['product'], [null, $chosen], true) ? $last : null;

            return $this->card($kind, $chosen, $details, $question, $before);
        };
        $card = $cardFor($products);
        // The card as it would stand there: words on a product can also be a part of the wish.
        if (self::putsWordsOn($card)) {
            $products = $this->withoutTile($products);
            if ($products === []) {
                return new Answer(Sentences::say('tile', $language).' '.Sentences::say('picture.elsewhere', $language), asked: true, settled: ['tile']);
            }
            $card = $cardFor($products);
        }

        return count($products) > 1 ? $this->choice($card, $products, $language) : $this->offer($card, $language, $question->customer === null);
    }

    /**
     * The one product that the customer means, or those that they have to choose from. Code never picks one of several
     * for them.
     *
     * @param  int|null  $onCard  the product of the card that they go on about
     * @return list<int> the ones that were just shown first
     */
    private function products(string $named, Question $question, ?int $onCard): array
    {
        $chosen = array_values(array_filter([$onCard, $question->page?->id]));
        $shown = array_column($question->shownLast(), 'id');
        if ($named === '') {
            return $chosen === [] ? $shown : [$chosen[0]];
        }

        $name = SearchText::fold($named);
        $exact = array_find([...array_filter([$question->page]), ...$question->shownBefore, ...$this->called($named)], fn (FoundProduct $product): bool => in_array($name, [SearchText::fold($product->name), SearchText::fold((string) $product->englishName)], true));
        if ($exact !== null) {
            return [$exact->id];
        }

        $found = array_column($this->called($named), 'id');

        return array_slice(array_values(array_intersect($chosen, $found)), 0, 1) ?: [...array_values(array_intersect($shown, $found)), ...array_values(array_diff($found, $shown))];
    }

    /** «المكتوب عليها» in a wish for a picture of the customer's room only says which product it is. */
    private static function putsWordsOn(PictureCard $card): bool
    {
        return $card->kind === 'writing' || $card->text !== '' || OwnerFacts::asksForWordsOn($card->wish)
            || ($card->kind === 'change' && preg_match(self::WRITTEN, implode(' ', SearchText::fold($card->wish))) === 1);
    }

    /**
     * @param  list<int>  $products
     * @return list<int>
     */
    private function withoutTile(array $products): array
    {
        $tile = array_filter($this->finder->byIds($products), fn (FoundProduct $product): bool => $product->isTile());

        return array_values(array_diff($products, array_column($tile, 'id')));
    }

    /** @return list<FoundProduct> */
    private function called(string $words): array
    {
        return array_values(array_filter($this->finder->find(ProductWish::fromModel(['words' => $words], [])), fn (FoundProduct $product): bool => $product->matched));
    }

    /**
     * @param  array<string, string>  $details
     * @param  array{kind: string, product: int|null, text: string, hand: string|null, craft: string|null, wish: string}|null  $before  the card that this one goes on from
     */
    private function card(string $kind, ?int $product, array $details, Question $question, ?array $before): PictureCard
    {
        $words = $question->customerWords();
        $shown = $product === null ? null : $this->shop->productsByIds([$product])->first();
        [$text, $offset] = $kind === 'room' ? ['', null] : self::written($details['text'] ?? '', $words, $before['text'] ?? '');
        // What they chose before holds until they say otherwise now.
        $now = array_diff(SearchText::fold(implode(' ', $before === null ? $words : [$question->message])), SearchText::fold(implode(' ', [$details['product'] ?? '', $shown?->name, $shown?->english_name])));
        $hand = self::named($details['hand'] ?? '', PictureCard::HANDS, $now) ?? $before['hand'] ?? null;
        $craft = self::named($details['craft'] ?? '', PictureCard::CRAFTS, $now) ?? $before['craft'] ?? null;
        // Only the team says how writing is put on copper or brass.
        $craft = $shown !== null && Lettering::on($shown) === Lettering::NO_SHELL ? null : $craft;
        $wish = self::wish($details['wish'] ?? '', $kind, $text, $question->message, $before['wish'] ?? '', $offset);
        $kind = $kind === 'change' && ($text !== '' || ($before['kind'] ?? null) === 'writing') ? 'writing' : $kind;

        return new PictureCard(
            $kind,
            $shown,
            $text,
            $kind === 'room' || ($text !== '' && preg_match('/\p{Arabic}/u', $text) !== 1) ? null : $hand,
            $kind === 'room' ? null : $craft,
            $wish,
            ready: $product !== null && match ($kind) {
                'writing' => $text !== '' && ($before['product'] ?? null) !== null,
                'change' => true,
                'room' => $wish !== '' && ($before['product'] ?? null) !== null,
            },
        );
    }

    /** @param  list<int>  $products */
    private function choice(PictureCard $card, array $products, string $language): Answer
    {
        $rows = $this->shop->productsByIds(array_slice($products, 0, ProductAgent::MOST_SHOWN))->each(fn (Product $product) => $product->setAttribute('reason', ''));
        $others = count($products) > ProductAgent::MOST_SHOWN ? ' '.Sentences::say('picture.others', $language) : '';

        return new Answer(Sentences::say("picture.choose.$card->kind", $language).$others, $rows->all(), asked: true, picture: $card);
    }

    private function offer(PictureCard $card, string $language, bool $isGuest): Answer
    {
        $say = fn (string $name, array $values = []): string => Sentences::say("picture.$name", $language, $values);
        $wish = $say('wish', ['wish' => implode($say('and'), explode("\n", $card->wish))]);
        $sentence = match (true) {
            ! $card->ready => $say($card->kind),
            $card->kind === 'writing' => $say('again.writing', [
                'text' => $card->text,
                'hand' => $card->hand === null ? '' : $say("hand.$card->hand"),
                'craft' => $card->craft === null ? '' : $say("craft.$card->craft"),
                'wish' => $card->wish === '' ? '' : $say('with', ['wish' => $wish]),
            ]),
            default => $say("again.$card->kind", ['wish' => $wish]),
        };

        return new Answer($sentence.($isGuest ? ' '.$say('guest') : ''), signIn: $isGuest, picture: $card);
    }

    /**
     * The words for the product as the customer wrote them, or nothing: a letter that the model changed would be made.
     *
     * @param  list<string>  $words
     * @return array{string, int|null} the letters and their byte offset in the current message, if there
     */
    private static function written(string $text, array $words, string $previous): array
    {
        $text = mb_trim(self::plain($text), ' «»"“”\'');
        // A name carried over from the last card need not be part of this wish at all.
        if (mb_strlen($text) > PictureCard::LONGEST_TEXT || preg_match('/[\p{L}\p{N}]/u', $text) !== 1
            || ($text === $previous && ! preg_match(self::WRITTEN, implode(' ', SearchText::fold(array_last($words)))))) {
            return [$previous, null];
        }
        // «لليان» is «ل» before «ليان». Before any other name nobody can tell: «ليان» would become «يان».
        $pattern = '/(?<![\p{L}\p{M}\p{N}])(?:ل(?=ل))?\K'.preg_quote($text, '/').'(?![\p{L}\p{M}\p{N}])/iu';
        foreach (array_reverse($words) as $ago => $said) {
            $message = self::plain($said);
            if (! preg_match_all($pattern, $message, $found, PREG_OFFSET_CAPTURE)) {
                continue;
            }
            // In “a Rose pattern and write Rose” only the second Rose belongs in the text field.
            $matches = array_filter($found[0], fn (array $match): bool => $match[0] === $text) ?: $found[0];
            $inscription = array_find($matches, function (array $match) use ($message): bool {
                $before = SearchText::fold(substr($message, 0, $match[1]));

                return preg_match(self::WRITTEN, (string) array_last($before)) === 1;
            }) ?? array_first($matches);

            return [$inscription[0], $ago === 0 ? $inscription[1] : null];
        }

        return [$previous, null];
    }

    /** One way to write each letter, and one space between words. */
    private static function plain(string $text): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', (string) Normalizer::normalize(mb_scrub($text))));
    }

    /**
     * @param  list<string>  $known
     * @param  array<int, string>  $words  folded, without those of the product's own name: «صينية محفورة» asks for no laser
     */
    private static function named(string $value, array $known, array $words): ?string
    {
        return in_array($value, $known, true) && preg_match(self::NAMED[$value], implode(' ', $words)) === 1 ? $value : null;
    }

    /** All that they have wished so far: every picture starts again from the product's own photo. */
    private static function wish(string $wish, string $kind, string $text, string $message, string $before, ?int $inscription): string
    {
        // «وخشبها» may lose the letter that only links it, and «بالصالون» may be told as «في الصالون».
        $said = ' '.implode(' ', SearchText::fold($message)).' ';
        $isTheirs = array_all(SearchText::fold($wish), fn (string $word): bool => $word === 'في' || preg_match("/ [وفبل]?$word /u", $said) === 1);
        $message = self::plain($message);
        $new = $isTheirs && ($wish !== '' || $kind !== 'change' || $text !== '') ? self::plain($wish) : $message;
        // Only remove the inscription if this part of the message actually contains it.
        if ($inscription !== null) {
            $start = strpos($message, $new);
            if ($start !== false && $inscription >= $start && $inscription + strlen($text) <= $start + strlen($new)) {
                $new = substr_replace($new, '', $inscription - $start, strlen($text));
            } elseif ($start === false && substr_count($message, $text) === 1) {
                // The wish can leave out the quotation marks around an unambiguous name.
                $new = (string) preg_replace('/(?<![\p{L}\p{M}\p{N}])'.preg_quote($text, '/').'(?![\p{L}\p{M}\p{N}])/u', '', $new, 1);
            }
        }
        $new = mb_trim(self::plain($new), ' .،,؛;«»"“”');
        $lines = array_values(array_unique(array_filter([...explode("\n", $before), $new], filled(...))));
        while (mb_strlen(implode("\n", $lines)) > PictureCard::LONGEST_WISH) {
            array_shift($lines);
        }

        return implode("\n", $lines);
    }
}
