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
    private const TOPICS = ['damaged' => true, 'wrong' => true, 'missing' => true, 'late' => true, 'cancel' => true, 'change' => true, 'refund' => true, 'complaint' => false, 'asked' => false];

    /** Nothing has gone wrong. */
    private const NO_REGRET = ['change', 'asked'];

    /** Where a photo helps the team. */
    private const TO_SEE = ['damaged', 'wrong'];

    private const LONGEST_MESSAGE = 600;

    // The words below are folded (SearchText::fold): without «ال», and with ي for ى and و for ؤ.

    private const SPEAK = '(?:\p{L}{0,2}(?:حكي|حاكي|كلم|تحدث|تواصل|راسل)\p{L}*|talk\p{L}*|speak\p{L}*|chat|contact)';

    private const PERSON = '(?:موظف\p{L}*|شخص|انسان|حدا|احد|مسوول\p{L}*|مدير\p{L}*|human|person|someone|somebody|employee|staff|manager)';

    /** After the person it has to be with the customer: "a gift for someone who speaks Arabic" asks for nobody. */
    private const WITH_ME = '(?:[انب](?:حكي|حاكي|كلم|تحدث|تواصل|راسل)\p{L}*|\p{L}{0,2}(?:حكي|تحدث|تواصل|تكلم)\p{L}* مع(?:ي|نا)|\p{L}{0,2}كلمن[يا]|(?:i can|i could|to) (?:talk|speak|chat))';

    /** Asked for without a word of speaking: «بدي موظف», «وين المسؤول؟», "a real person". */
    private const PLAINLY = '(?:(?:بدي|بدنا|اريد|نريد|وين|اعط[ويا]ني|عط[ويا]ني) (?:موظف\p{L}*|مسوول\p{L}*|انسان|مدير)|حدا من (?:فريق|موظفين|متجر|محل)'
        .'|(?:want|need|get me) (?:an? |the |your )?(?:real |live )?(?:human|person|employee|manager|agent)|(?:real|actual|live) (?:human|person|agent|employee))';

    private const COMPLAINT = '/\b(?:شكو[يه]|[ات]شتكي|complain\p{L}*)\b/u';

    /** What a message may ask of the team only when the customer asked for it, each with the ways in which they may say it. Letters as in plain(). */
    private const WISHES = [
        'the day' => ['/موعد|\bمتي\b|وقت (?:ال)?(?:وصول|تسليم|توصيل)|\bwhen (?:will|can|is|does)\b|\b(?:arrival|delivery) (?:date|time)/u', '/\b[ولب]?(?:موعد\p{L}*|متي|ا?يمت[اي]?|امت[اي])\b|اي يوم|كم يوم|\bwhen (?:will|can|is|does|do)\b|what day|how long/u'],
        'cancelling' => ['/الغا[ءئؤ]|\b[وف]?[ان]لغي\b|\bcancel/u', '/\b[وفل]?[انتي]{0,2}لغ(?:[يو]|ا[ءئؤ])\p{L}*|كنسل|\bما (?:عاد )?بد(?:ي|نا)\b|\bبطلت\b|cancel|(?:not|don.?t|no longer) want/u'],
        'money' => ['/استرد|استرجاع (?:ال)?(?:مبلغ|ثمن|نقود|مال)|تعويض|\brefund|money back|\bcompensat/u', '/استرد|\b[وفبل]?(?:ال)?(?:مصار[يا]\p{L}*|مصريات\p{L}*|فلوس\p{L}*|نقود\p{L}*|مبلغ\p{L}*|ثمن(?:ه|ها)?|حق(?:ي|ه|ها|و)|تعويض\p{L}*)\b|عوضو|refund|money|compensat/u'],
        'another one' => ['/ستبد|تبديل|بديل|\breplac|\bexchang/u', '/\b[وفبل]?(?:ال)?(?:[انتي]?بد[يا]?ل\p{L}*|[انتي]?ستبد\p{L}*|تبديل\p{L}*|غير(?:ه|ها|و|وا|وها|وه|ولي)|تاني[ةه]?|ثاني[ةه]?|جديد[ةه]?)\b|replac|exchang|another|new one/u'],
        'sending it back' => ['/ارجاع|\b[وف]?[ان]رجع|\b[وف]?اعيد|اعادة|\breturn|\bsend (?:it|them) back/u', '/\b[وفبل]?(?:ال)?[انتي]{0,2}(?:رجع|رجاع)\p{L}*|مرتجع|\b[وف]?[انت]عيد|اعادة|return|send (?:it|them) back/u'],
        'a repair' => ['/اصلاح|تصليح|\brepair|\bfix/u', '/صلح|صلاح|تصليح|صيان|رمم|ترميم|repair|fix/u'],
        'a gift' => ['/خصم|تخفيض|حسم|مجان|\bdiscount|\bfree\b/u', '/خصم|تخفيض|حسم|مجان|بلاش|discount|\bfree\b/u'],
        'a call' => ['/اتصال|\bتتصل|هاتفي|مندوب|\bcall|\bphone/u', '/اتصل|تصلو|اتصال|\bدق(?:و|وا|ولي|لي)\b|تلفون|هاتف|مندوب|\bcall|\bphone/u'],
    ];

    public function __construct(private readonly CustomerOrders $orders) {}

    /** @param  array<string, string>  $details  `topic` and `message`, as the model wrote them */
    public function answer(Question $question, string $language, array $details): Answer
    {
        $topic = isset(self::TOPICS[$details['topic'] ?? '']) ? $details['topic'] : 'asked';
        $order = self::TOPICS[$topic] ? $this->order($question, $language) : null;
        $offer = $this->offer($question, $language, $topic, self::checked($details['message'] ?? '', $question), $order);
        $regret = in_array($topic, self::NO_REGRET, true) ? '' : Sentences::say("person.regret.$topic", $language).' ';

        return $offer->with(['text' => $regret.$offer->text]);
    }

    /** Adds the offer to an answer that somebody else gave, for a customer who asked for a person or whom two answers did not help. */
    public function addTo(Answer $answer, Question $question, string $language): Answer
    {
        $offer = $this->offer($question, $language, 'asked', $question->message, count($answer->orders) === 1 ? $answer->orders[0] : null);

        return $answer->with(['text' => "$answer->text\n\n$offer->text", 'signIn' => $answer->signIn || $offer->signIn, 'person' => $offer->person]);
    }

    /** «بدي احكي مع موظف», "a real person": what the model may have missed. «هدية لموظف» is no such wish. */
    public static function isWanted(string $message): bool
    {
        $words = implode(' ', SearchText::fold($message));
        $between = '(?: \S+){0,3} ';

        return preg_match('/\b(?:'.self::SPEAK.$between.self::PERSON.'|'.self::PERSON.$between.self::WITH_ME.'|'.self::PLAINLY.')\b/u', $words) === 1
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
        $latest = in_array('orders', config('services.chatbot.agents'), true) ? $this->orders->latest($question) : collect();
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
