<?php

namespace Tests\Feature\Assistant;

use App\Console\Commands\AskAssistant;
use App\Models\Category;
use App\Models\Product;
use App\Services\assistant\Answer;
use App\Services\assistant\MessageToTeam;
use Tests\TestCase;

class AskAssistantTest extends TestCase
{
    public function test_a_mirror_can_follow_a_bag_but_cannot_replace_it_as_the_first_gift(): void
    {
        $question = (require resource_path('assistant/questions.php'))['use: with a dress'];
        $bag = (new Product)->setRelation('category', new Category(['name' => 'شناتي خشب']));
        $mirror = (new Product)->setRelation('category', new Category(['name' => 'مرايا صدف']));
        $check = new AskAssistant;

        // Check the cards alone, without asking an agent.
        $question['expects'] = 'any';
        $this->assertSame(['another first category'], $check->productFaults($question, new Answer('', [$mirror, $bag])));
        $this->assertSame([], $check->productFaults($question, new Answer('', [$bag, $mirror])));
        $this->assertContains('another first category', $check->productFaults($question, new Answer('')));
    }

    public function test_a_choice_that_nobody_offered_is_a_fault_and_the_product_in_the_subject_hides_no_topic(): void
    {
        $subject = trans('assistant.person.subject.damaged', locale: 'ar').': فنجان';
        $choice = ['topic' => 'damaged', 'ready' => '', 'rows' => [['order_id' => 7], ['order_id' => 8]]];
        $letter = fn (?array $choice): Answer => new Answer('', orders: [], person: new MessageToTeam($subject, 'وصل مكسور', choice: $choice));
        $check = new AskAssistant;

        $this->assertSame([], $check->orderFaults(['orders' => [], 'person' => 'damaged'], $letter(null)));
        $this->assertSame(['other purchases to choose from'], $check->orderFaults(['orders' => [], 'person' => 'damaged'], $letter($choice)));
        $this->assertSame(['other purchases to choose from'], $check->orderFaults(['orders' => [], 'person' => 'damaged', 'choice' => ['cup']], $letter(null)));
        $this->assertSame(['another topic for a person'], $check->orderFaults(['orders' => [], 'person' => 'late'], $letter(null)));
    }
}
