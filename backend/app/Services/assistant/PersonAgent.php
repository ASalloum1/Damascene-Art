<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Services\search\SearchText;
use App\Support\Storefront;
use Illuminate\Support\Facades\Log;

/**
 * Hands a customer over to a person of the store's team (#199): a word of regret, and a message that is ready to be sent.
 * The owner decided which cases come here at once, before the assistant tries to solve them. The customer reads the
 * message, changes it and sends it as any other message to the team; nothing here sends it or says when somebody answers.
 */
final class PersonAgent implements Agent
{
    /** By topic, whether it is about an order, which then goes with the message. */
    private const TOPICS = ['damaged' => true, 'wrong' => true, 'late' => true, 'cancel' => true, 'refund' => true, 'complaint' => false, 'asked' => false];

    /** Where a photo helps the team. */
    private const TO_SEE = ['damaged', 'wrong'];

    private const LONGEST_MESSAGE = 600;

    // The words below are folded (SearchText::fold): without «ال», and with ي for ى and و for ؤ.

    private const SPEAK = '(?:\p{L}{0,2}(?:حكي|حاكي|كلم|تحدث|تواصل|راسل)\p{L}*|talk\p{L}*|speak\p{L}*|chat|contact)';

    private const PERSON = '(?:موظف\p{L}*|شخص|انسان|حدا|احد|مسوول\p{L}*|مدير\p{L}*|human|person|someone|somebody|employee|staff|manager)';

    private const COMPLAINT = '/\b(?:شكو[يه]|[ات]شتكي|complain\p{L}*)\b/u';

    /** What a message may ask of the team only when the customer asked for it, each with the ways in which they may say it. Letters as in plain(). */
    private const WISHES = [
        'the day' => ['/موعد|\bمتي\b|وقت (?:ال)?(?:وصول|تسليم|توصيل)|\bwhen (?:will|can|is|does)\b|\b(?:arrival|delivery) (?:date|time)/u', '/موعد|متي|يمت|امت[يا]|اي يوم|كم يوم|\bwhen\b|what day|how long|\bdate/u'],
        'cancelling' => ['/الغا[ءئؤ]|[ان]لغي\b|\bcancel/u', '/[انتي]لغ|لغ[يو]|كنسل|ما (?:عاد )?بد|بطل|cancel|not want|don.?t want|no longer/u'],
        'money' => ['/استرد|استرجاع (?:ال)?(?:مبلغ|ثمن|نقود|مال)|تعويض|\brefund|money back|\bcompensat/u', '/استرد|استرج|مصار|فلوس|نقود|مبلغ|ثمن|حق[هي]|عوض|refund|money|compensat/u'],
        'another one' => ['/ستبد|تبديل|بديل|\breplac|\bexchang/u', '/بد[يا]?ل|غير|تاني|جديد|replac|exchang|another|new one/u'],
    ];

    public function __construct(private readonly CustomerOrders $orders) {}

    /** @param  array<string, string>  $details  `topic` and `message`, as the model wrote them */
    public function answer(Question $question, string $language, array $details): Answer
    {
        $topic = isset(self::TOPICS[$details['topic'] ?? '']) ? $details['topic'] : 'asked';
        $order = self::TOPICS[$topic] ? $this->order($question, $language) : null;
        $offer = $this->offer($question, $language, $topic, self::checked($details['message'] ?? '', $question), $order);
        $regret = $topic === 'asked' ? '' : Sentences::say("person.regret.$topic", $language).' ';

        return $offer->with(['text' => $regret.$offer->text]);
    }

    /** Adds the offer to an answer that somebody else gave, for a customer who asked for a person or whom two answers did not help. */
    public function addTo(Answer $answer, Question $question, string $language): Answer
    {
        $offer = $this->offer($question, $language, 'asked', $question->message);

        return $answer->with(['text' => "$answer->text\n\n$offer->text", 'signIn' => $answer->signIn || $offer->signIn, 'person' => $offer->person]);
    }

    /** «بدي احكي مع موظف», "a real person": what the model may have missed. «هدية لموظف» is no such wish. */
    public static function isWanted(string $message): bool
    {
        $words = implode(' ', SearchText::fold($message));
        $between = '(?: \S+){0,3} ';

        return preg_match('/\b(?:'.self::SPEAK.$between.self::PERSON.'|'.self::PERSON.$between.self::SPEAK.')\b/u', $words) === 1
            || preg_match(self::COMPLAINT, $words) === 1;
    }

    private function offer(Question $question, string $language, string $topic, string $message, ?Cart $order = null): Answer
    {
        $isGuest = $question->customer === null;
        $sentence = match (true) {
            $isGuest => 'guest',
            in_array($topic, self::TO_SEE, true) => 'ready_with_photo',
            default => 'ready',
        };

        return new Answer(
            Sentences::say("person.$sentence", $language),
            orders: $order === null ? [] : [$order],
            signIn: $isGuest,
            person: new MessageToTeam(Sentences::say("person.subject.$topic", $language), $message, $order),
        );
    }

    /** The one order that is meant. Between two, the customer chooses in the message's form. */
    private function order(Question $question, string $language): ?Cart
    {
        $latest = $this->orders->latest($question);
        $meant = $latest->isEmpty() ? null : $this->orders->meant($question, $latest, $language);

        return $meant !== null && $meant['orders']->count() === 1 ? $meant['orders'][0] : null;
    }

    /** It goes out in the customer's name, so a number, an address or a wish that is not theirs sends their own words instead. */
    private static function checked(string $message, Question $question): string
    {
        $message = trim($message);
        $numbers = fn (string $text): array => array_column(Amounts::in($text), 'value');
        $said = $question->customerWords();
        $faults = array_filter([
            'length' => $message === '' || mb_strlen($message) > self::LONGEST_MESSAGE,
            'number' => array_diff($numbers($message), $numbers(implode("\n", $said))) !== [],
            'address' => AnswerCheck::aboutTheStore($said, [], site: parse_url(Storefront::url(), PHP_URL_HOST) ?: null)->faults($message) !== [],
            'wish' => array_any(self::WISHES, fn (array $wish): bool => preg_match($wish[0], self::plain($message)) === 1 && preg_match($wish[1], self::plain(implode("\n", $said))) !== 1),
        ]);
        if ($faults === []) {
            return $message;
        }
        Log::notice('PersonAgent::checked put the customer\'s own words in place of a message.', ['agent' => 'person', 'faults' => array_keys($faults)]);

        return $question->message;
    }

    /** Without vowel marks, and with one alef. SearchText::fold would take «ال» off «إلغاءه» too. */
    private static function plain(string $text): string
    {
        return strtr((string) preg_replace('/\p{Mn}|ـ/u', '', mb_strtolower($text)), ['أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ى' => 'ي']);
    }
}
