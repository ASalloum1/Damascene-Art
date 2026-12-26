<?php

namespace Tests\Feature\customers;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\SendsRestorations;
use Tests\TestCase;

/** #414: a customer sends a photo of a mosaic box and the damage painted on it. */
class RestorationTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
    }

    public function test_a_photo_and_its_painted_damage_are_taken_at_once_and_wait_for_their_turn(): void
    {
        $this->signedInCustomer();

        $sent = $this->send()->assertStatus(202)->json('data.restoration');

        $this->assertSame('queued', $sent['status']);
        $this->assertSame([400, 300], [$sent['width'], $sent['height']]);
        $this->assertNull($sent['reason']);
        $this->assertNull($sent['damage_share']);
        $this->assertNull($sent['result_url']);
        $this->assertSame($sent, $this->restoration($sent['id']));
        $this->assertSame('red green / blue yellow', $this->seenIn($this->picture($sent['photo_url'])));
        $mask = $this->picture($sent['mask_url']);
        $this->assertSame([400, 300], [imagesx($mask), imagesy($mask)]);
        $this->assertSame('black black / black black', $this->seenIn($mask));
    }
}
