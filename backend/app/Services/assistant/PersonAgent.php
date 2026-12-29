<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Services\search\SearchText;

/**
 * Hands a customer over to a person of the store's team (#199): a word of regret, and a message that is ready to be sent.
 * The owner decided which cases come here at once, before the assistant tries to solve them. The message goes out in the
 * customer's name, so it is what they wrote. The model writes one too (app/agents/person.py), and it is not used: no rule
 * was found that notices each wish that it adds. The customer reads the message, changes it and sends it as any other
 * message to the team; nothing here sends it or says when somebody answers.
 */
final class PersonAgent implements Agent
{
    /** Nothing has gone wrong. */
    private const NO_REGRET = ['change', 'asked'];

    /** Where a photo helps the team. */
    private const TO_SEE = ['damaged', 'wrong'];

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
        .'|^(?:(?:هل )?(?:في|فيه|يوجد|عندكم|ممكن) )?(?:موظف|مسوول)\p{L}{0,2}(?: (?:لو سمحت\p{L}*|من فضلك\p{L}*|رجاء|بليز|هون|هنا|متاح|موجود))?$'
        .'|^'.self::SERVICE.'|(?:بدي|اريد|وين|رقم|كيف|'.self::SPEAK.'|'.self::ADDRESS.'|want|need|call|number)(?: \S+){0,3} '.self::SERVICE.')';

    private const TEAM = '(?:فريق\p{L}*|(?:the|your) team)';

    private const COMPLAINT = '/\b(?:شكو[يه]|[ات]شتكي|complain\p{L}*)\b/u';

    public function __construct(private readonly PurchaseChoice $choice) {}

    /** @param  array<string, string>  $details  `topic`, as the model named it */
    public function answer(Question $question, string $language, array $details): Answer
    {
        $topic = $details['topic'] ?? 'asked';
        $aboutOrder = in_array($topic, PurchaseChoice::TOPICS, true);
        if (! $aboutOrder && $topic !== 'complaint') {
            $topic = 'asked';
        }
        $rows = $aboutOrder ? $this->choice->forMessage($question, $topic, $language) : [];
        $orders = ! $aboutOrder ? null : (count($rows) === 1 ? [$rows[0]->order] : []);
        $offer = $this->offer($question, $language, $topic, $orders, $rows);
        $regret = in_array($topic, self::NO_REGRET, true) ? '' : Sentences::say("person.regret.$topic", $language).' ';

        return $offer->with(['text' => $regret.$offer->text]);
    }

    public function reply(Question $question, string $language): ?Answer
    {
        $reply = $this->choice->reply($question);
        if (! $reply) {
            return null;
        }
        [$topic, $message, $row] = $reply;

        return $this->offer($question, $language, $topic, [$row->order], [$row], $message);
    }

    /** Adds the offer to an answer that somebody else gave, for a customer who asked for a person or whom two answers did not help. */
    public function addTo(Answer $answer, Question $question, string $language): Answer
    {
        $offer = $this->offer($question, $language, 'asked', $answer->orders);

        return $answer->with(['text' => "$answer->text\n\n$offer->text", 'signIn' => $answer->signIn || $offer->signIn, 'person' => $offer->person]);
    }

    /** «بدي احكي مع موظف», "a real person": what the model may have missed. «هدية لموظف» is no such wish. */
    public static function isWanted(string $message): bool
    {
        $words = implode(' ', SearchText::fold($message));
        $between = '(?: \S+){0,3} ';

        return preg_match('/\b(?:'.self::SPEAK.'(?: \S+)? (?:مع|علي|الي|to|with)'.$between.'(?:'.self::PERSON.'|'.self::TEAM.')|'.self::ADDRESS.$between.self::PERSON.'|'.self::PERSON.$between.self::WITH_ME.'|'.self::PLAINLY.')\b/u', $words) === 1
            || preg_match(self::COMPLAINT, $words) === 1;
    }

    /**
     * @param  list<Cart>|null  $orders  null only when the question is not about orders
     * @param  list<Purchase>  $rows  eligibility checked for the topic
     */
    private function offer(Question $question, string $language, string $topic, ?array $orders, array $rows = [], ?string $message = null): Answer
    {
        $isGuest = $question->customer === null;
        $sentence = match (true) {
            $isGuest => 'guest',
            in_array($topic, self::TO_SEE, true) => 'ready_with_photo',
            default => 'ready',
        };

        $ready = Sentences::say("person.$sentence", $language);
        $subject = Sentences::say("person.subject.$topic", $language);
        $one = count($rows) === 1 ? $rows[0] : null;
        $choice = count($rows) > 1 ? [
            'topic' => $topic, 'ready' => $ready,
            'rows' => array_map(fn (Purchase $row) => $row->row($subject, $language), $rows),
        ] : null;

        return new Answer(
            $choice ? Sentences::say($rows[0]->line ? 'person.product' : 'person.order', $language) : $ready,
            orders: $orders,
            signIn: $isGuest,
            person: new MessageToTeam(
                $one?->subject($subject, $language) ?? $subject,
                $message ?? $question->message,
                count($orders ?? []) === 1 ? $orders[0] : null,
                $orders === null ? $question->oneProduct()?->id : null,
                $one?->line?->id,
                $choice,
            ),
        );
    }
}
