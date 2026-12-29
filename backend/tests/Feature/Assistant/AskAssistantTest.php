<?php

namespace Tests\Feature\Assistant;

use App\Console\Commands\AskAssistant;
use App\Models\Category;
use App\Models\Product;
use App\Services\assistant\Answer;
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
}
