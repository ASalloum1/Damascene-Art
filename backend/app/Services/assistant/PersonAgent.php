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

    private const SPEAK = '(?:[انتي]{0,2}(?:حكي|حاكي|تحدث|تواصل)|حول(?:ني|وني)|وصل(?:ني|وني)|talk\p{L}*|speak\p{L}*|spoke|chat|connect me|transfer me|put me through)';

    /** «كلّم موظف» needs no «مع». */
    private const ADDRESS = '(?:[انت](?:كلم|راسل|حاكي)|contact|reach)';

    private const PERSON = '(?:موظف\p{L}*|شخص|انسان|حدا|احد|مسوول\p{L}*|مدير\p{L}*|human|person|someone|somebody|employee|staff|manager|agent|representative)';

    /** After the person it has to be with the customer: "a gift for someone who speaks Arabic" asks for nobody. */
    private const WITH_ME = '(?:[انب](?:حكي|حاكي|كلم|تحدث|تواصل|راسل)\p{L}*|\p{L}{0,2}(?:حكي|تحدث|تواصل|تكلم)\p{L}* مع(?:ي|نا)|\p{L}{0,2}كلمن[يا]|(?:i can|i could|to) (?:talk|speak|chat))';

    private const SERVICE = '(?:خدمه (?:عملا|زباين|زبون|عميل)|دعم فني|customer (?:service|support|care)|support team)';

    /** Asked for without a word of speaking: «بدي موظف», «وين المسؤول؟», "a real person". */
    private const PLAINLY = '(?:(?:بدي|بدنا|اريد|نريد|وين|اعط[ويا]ني|عط[ويا]ني) (?:موظف\p{L}*|مسوول\p{L}*|انسان|مدير)|(?:^|(?:في|فيه|وين|يوجد|ممكن|بدي|اريد) )(?:حدا|احد) من (?:فريق|موظفين|متجر|محل)'
        .'|(?:want|need|get me) (?:an? |the |your )?(?:real |live )?(?:human|person|employee|manager|agent)|(?:real|actual|live) (?:human|person|agent|employee)'
        .'|^'.self::SERVICE.'|(?:بدي|اريد|وين|رقم|كيف|'.self::SPEAK.'|'.self::ADDRESS.'|want|need|call|number)(?: \S+){0,3} '.self::SERVICE.')';

    private const COMPLAINT = '/\b(?:شكو[يه]|[ات]شتكي|complain\p{L}*)\b/u';

    /**
     * What a message may ask of the team only when the customer asked for it: how the model may put it, and how they
     * may. Whatever they may say, the model may say too. Letters as in plain().
     */
    private const WISHES = [
        'the day' => ['موعد(?: (?:ال)?(?:وصول|تسليم|توصيل))?|متي|وقت (?:ال)?(?:وصول|تسليم|توصيل)|when (?:will|can|is|does)|(?:arrival|delivery) (?:date|time)', '[ولب]?(?:موعد|متي|ا?يمت[اي]?|امت[اي])|اي يوم|كم يوم|when (?:will|can|is|does|do)|what day|how long'],
        'cancelling' => ['[وفبل]?(?:ال)?الغا[ءئؤ]?|[وف]?[ان]لغي|cancel', '[وفلب]?[انتي]{0,2}لغ(?:[يو]|ا[ءئؤ]?)|كنسل|ما (?:عاد )?بد(?:ي|نا) (?:ايا|يا|ال?طلب|هالطلب)|بطلت|cancel|(?:not|don.?t|no longer) want (?:it|them|this|that|the order|my order)'],
        'money' => ['[وفبل]?(?:ال)?استرداد|[وف]?[ان]ستر(?:د|جع) (?:ال)?(?:مبلغ|ثمن|نقود|مال)|رد (?:ال)?(?:مبلغ|ثمن|نقود|مال|فلوس)|اعاد[ةه] (?:ال)?(?:مبلغ|ثمن|نقود|مال)|استرجاع (?:ال)?(?:مبلغ|ثمن|نقود|مال)|تعويض|refund|money back|compensat', '[وفبل]?(?:ال)?(?:استرد|مصار[يا]|مصريات|فلوس|نقود|مبلغ|ثمن(?:ه|ها)?(?!\p{L})|حق(?:ي|ه|ها|و)(?!\p{L})|تعويض)|عوضو|refund|money|compensat'],
        'another one' => ['[وفبل]?(?:ال)?(?:[انتي]?ستبد|تبديل|بديل)|replac|exchang', '[وفبل]?(?:ال)?(?:[انتي]?بد[يا]?ل|[انتي]?ستبد|تبديل|غير(?:ه|ها|و|وا|وها|وه|ولي)(?!\p{L})|تاني[ةه]?(?!\p{L})|ثاني[ةه]?(?!\p{L})|جديد[ةه]?(?!\p{L}))|replac|exchang|another|new one'],
        'sending it back' => ['[وفبل]?(?:ال)?ارجاع|[وف]?[ان]رجع|[وف]?اعيد|اعاد[ةه]|return|send (?:it|them) back', '[وفبل]?(?:ال)?[انتي]{0,2}(?:رجع|رجاع)|مرتجع|[وف]?[انت]عيد|اعاد[ةه]|return|send (?:it|them) back'],
        // «صلاح» is a name.
        'a repair' => ['[وفبل]?(?:ال)?(?:اصلاح|تصليح)|repair|fix', '[وفبل]?(?:ال)?(?:اصلاح|تصليح|[انتي]{1,2}صلح|صلح(?:و|لي)|صيان|رمم|[انتي]رمم|ترميم)|repair|fix'],
        'a gift' => ['خصم|تخفيض|حسم|مجان|discount|free(?!\p{L})', '[وفبل]?(?:ال)?(?:خصم|تخفيض|حسم|مجان)|بلاش|discount|free(?!\p{L})'],
        'a call' => ['[وفبل]?(?:ال)?اتصال|تتصل|هاتفي|مندوب|call|phone', '[وفبل]?(?:ال)?(?:[انتي]?تصلو|اتصل|اتصال|دق(?:و|وا|ولي|لي)(?!\p{L})|تلفون|هاتف|مندوب)|call|phone'],
    ];

    /** «ما بدي استبدله» asks for no exchange. */
    private const NEGATED = '/(?<!\p{L})(?:ما|مو|مش|لا|بلا|بدون|من دون|ليس|لست|not|never|no|without|don.?t|doesn.?t|didn.?t|won.?t)(?: \S+){0,3}\s*$/u';

    /** A message asks for something from one of these words to the end of the clause. */
    private const REQUEST = '/(?<!\p{L})[وف]?(?:ارجو\p{L}*|نرجو\p{L}*|اريد|نريد|اود|نود|[انت]?طلب منكم|اطلب|نطلب|اتمني|نتمني|احتاج|نحتاج|يرجي|(?:ال)?رجاء|بدي|بدنا|يمكنكم|please|kindly|i want|i need|i.?d like|(?:i|we) would like|(?:could|can|would) you|i (?:request|ask|demand|expect))(?!\p{L})([^.،,؛;!?؟\n]*)/u';

    /** What any customer writes to a team, whatever they want: help, an answer, to know where it is. */
    private const NEUTRAL = '/^[وفبل]{0,2}(?:ال)?(?:ان|من|في|عن|علي|الي|مع|ما|هو|هي|اي|كل|هذا|هذه|ذلك|لي|بي|لو|اذا|هل|كان|يكون|تم|ب?اقرب|اسرع|وقت|ممكن|فرص[ةه]|سمحتم|فضلكم|منكم|عليه|عليها|لديكم|معي|لكم|شكرا'
        .'|رد|تردوا|جواب|اجاب[ةه]|مساعد\p{L}*|تساعدوني|استفسار|معرف[ةه]|اعرف|توضيح|توضحوا|افاد\p{L}*|اخبار\p{L}*|تخبروني|اعلام\p{L}*|تواصل|تتواصلوا|متابع[ةه]|تحقق|تتحققوا|تاكد|مراجع[ةه]|نظر|حل|تجدوا|ايجاد|مناسب|وضع|حال[ةه]|مكان\p{L}*|سبب|طلب\p{L}*|موضوع|امر|مشكل[ةه]|موظف|شخص|فريق|تحدث|تكلم|اتحدث'
        .'|please|to|the|a|an|my|me|it|its|this|is|are|was|be|of|on|in|for|with|about|and|or|you|your|where|what|why|if|as|at|soon|possible|help|reply|answer|respond|know|let|tell|check|look|into|see|find|out|solution|solve|advise|contact|status|order|issue|problem|team|someone|speak|talk|get|have|information|update|thanks?|matter)$/u';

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

        return preg_match('/\b(?:'.self::SPEAK.'(?: \S+)? (?:مع|علي|الي|to|with)'.$between.self::PERSON.'|'.self::ADDRESS.$between.self::PERSON.'|'.self::PERSON.$between.self::WITH_ME.'|'.self::PLAINLY.')\b/u', $words) === 1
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
            'address' => array_intersect(['amount', 'address'], AnswerCheck::aboutTheStore($said, [], site: parse_url(Storefront::url(), PHP_URL_HOST) ?: null)->faults($message)) !== [],
            'wish' => self::asksForMore(self::plain($message), array_map(self::plain(...), $said)),
        ]);
        if ($faults === []) {
            return $message;
        }
        Log::notice('PersonAgent::checked put the customer\'s own words in place of a message.', ['agent' => 'person', 'faults' => array_keys($faults)]);

        return $question->message;
    }

    /**
     * Whether a message asks for something that the customer did not. What this does not know counts as not asked for:
     * their own words are never wrong.
     *
     * @param  list<string>  $said
     */
    private static function asksForMore(string $message, array $said): bool
    {
        [$theirs, $others] = [[], []];
        foreach (self::WISHES as [$formal, $spoken]) {
            $asked = array_any($said, fn (string $words): bool => self::asksFor($spoken, $words));
            $asked ? $theirs[] = "$formal|$spoken" : $others[] = "$formal|$spoken";
        }
        if (array_any($others, fn (string $wish): bool => preg_match("/(?<!\p{L})(?:$wish)/u", $message) === 1)) {
            return true;
        }

        preg_match_all(self::REQUEST, $message, $requests);
        // «استبدالها» is one word: what they asked for goes with its ending.
        $rest = preg_replace(array_map(fn (string $wish): string => "/(?<!\p{L})(?:$wish)\p{L}*/u", $theirs), ' ', $requests[1]);
        preg_match_all('/\p{L}+/u', implode(' ', (array) $rest), $words);
        preg_match_all('/\p{L}+/u', implode(' ', $said), $known);

        return array_any($words[0], fn (string $word): bool => preg_match(self::NEUTRAL, $word) !== 1 && ! in_array($word, $known[0], true));
    }

    /** Whether the customer says it, and not «ما بدي» before it. */
    private static function asksFor(string $wish, string $words): bool
    {
        return array_any(preg_split('/[.،,؛;!?؟\n]|(?<!\p{L})(?:بس|لكن|but)(?!\p{L})/u', $words) ?: [], function (string $clause) use ($wish): bool {
            preg_match_all("/(?<!\p{L})(?:$wish)/u", $clause, $found, PREG_OFFSET_CAPTURE);

            return array_any($found[0], fn (array $match): bool => preg_match(self::NEGATED, substr($clause, 0, $match[1])) !== 1);
        });
    }

    /** Without vowel marks, and with one alef. SearchText::fold would take «ال» off «إلغاءه» too. */
    private static function plain(string $text): string
    {
        return strtr((string) preg_replace('/\p{Mn}|ـ/u', '', mb_strtolower($text)), ['أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ى' => 'ي']);
    }
}
