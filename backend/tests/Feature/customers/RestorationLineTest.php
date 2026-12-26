<?php

namespace Tests\Feature\customers;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\ReadsSentEmails;
use Tests\Concerns\SendsRestorations;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/**
 * #414: the queue moves the pictures through the engine one after another, in short steps. The engine
 * is a fake with the service's answers; the worker is the one of `npm run dev`, one job at a time.
 */
class RestorationLineTest extends TestCase
{
    use ReadsSentEmails;
    use RefreshDatabase;
    use SendsRestorations;

    private FakeMosaicEngine $engine;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
        $this->engine = new FakeMosaicEngine;
        $this->freezeSecond();
    }

    public function test_a_picture_goes_through_the_engine_to_its_owner(): void
    {
        $this->signedInCustomer();
        $id = $this->send()->assertStatus(202)->json('data.restoration.id');
        $this->assertSame([], $this->engine->received);

        $this->step(0);
        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->assertSame('red green / blue yellow', $this->seenIn(imagecreatefromstring($this->engine->received[0]['photo'])));
        $this->assertSame('white', $this->colourAt(imagecreatefromstring($this->engine->received[0]['mask']), 200, 150));
        $this->assertNull($this->engine->received[0]['corners']);

        $this->step();
        $this->assertSame('processing', $this->restoration($id)['status']);

        $this->engine->finish('ready', ['damage_share' => 0.21, 'coverage' => 1.0], $this->restored());
        $this->step();
        $ready = $this->restoration($id);
        $this->assertSame('ready', $ready['status']);
        $this->assertSame(0.21, $ready['damage_share']);
        $this->assertNotNull($ready['finished_at']);
        $this->assertSame('yellow yellow / yellow yellow', $this->seenIn($this->picture($ready['result_url'])));
        $this->assertSame('red green / blue yellow', $this->seenIn($this->picture($ready['photo_url'])));

        // The engine keeps nothing of it, and the line stops by itself.
        $this->assertSame(['job-1'], $this->engine->forgotten);
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
    }

    /**
     * The engine's codes, and what the customer gets. The share of the lid explains a refusal.
     *
     * @param  array<string, mixed>  $more
     */
    #[TestWith(['corners_not_found', [], 'needs_corners', null, null])]
    #[TestWith(['damage_too_large', ['damage_share' => 0.47], 'rejected', 'damage_too_large', 0.47])]
    #[TestWith(['image_unsuitable', ['damage_share' => 0.05], 'rejected', 'image_unsuitable', 0.05])]
    #[TestWith(['image_unsuitable', [], 'rejected', 'image_unsuitable', null])]
    #[TestWith(['error', [], 'failed', null, null])]
    #[TestWith(['a_code_of_tomorrow', [], 'failed', null, null])]
    public function test_every_end_of_the_engines_work_reaches_the_customer(string $code, array $more, string $status, ?string $reason, ?float $share): void
    {
        $id = $this->sendAndStart();
        $this->engine->finish($code, $more);

        $this->step();

        $end = $this->restoration($id);
        $this->assertSame([$status, $reason, $share, null], [$end['status'], $end['reason'], $end['damage_share'], $end['result_url']]);
        $this->assertSame(['job-1'], $this->engine->forgotten);
        $this->assertSame(0, DB::table('jobs')->count(), 'The line goes on without a picture.');
    }

    /** A refusal of the photo is the photo's; an error is ours, and the customer can repeat it. */
    #[TestWith(['image_unsuitable', 'rejected', 'image_unsuitable'])]
    #[TestWith(['damage_too_large', 'rejected', 'damage_too_large'])]
    #[TestWith(['error', 'failed', null])]
    public function test_a_picture_that_the_engine_refuses_at_once_ends_too(string $code, string $status, ?string $reason): void
    {
        $this->signedInCustomer();
        $id = $this->send()->json('data.restoration.id');
        $this->engine->refusal = ['code' => $code, 'detail' => 'test'];

        $this->step(0);

        $end = $this->restoration($id);
        $this->assertSame([$status, $reason], [$end['status'], $end['reason']]);
        $this->assertNotNull($end['finished_at']);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    public function test_a_busy_engine_never_fails_a_picture(): void
    {
        $this->signedInCustomer();
        $id = $this->send()->json('data.restoration.id');
        $this->engine->busy = true;
        foreach (range(1, 100) as $step) {
            $this->step();
        }
        $this->assertSame('queued', $this->restoration($id)['status']);

        $this->engine->busy = false;
        $this->step();

        $this->assertSame('processing', $this->restoration($id)['status']);
    }

    public function test_a_picture_sent_while_the_engine_is_down_is_kept_and_failed(): void
    {
        $this->signedInCustomer();
        $this->engine->down = true;
        $sent = $this->send()->assertStatus(202)->json('data.restoration');

        $this->step(0);

        $this->assertSame(['failed', null], [$this->restoration($sent['id'])['status'], $this->restoration($sent['id'])['reason']]);
        $this->assertSame('red green / blue yellow', $this->seenIn($this->picture($sent['photo_url'])));
        $this->assertSame(0, DB::table('jobs')->count());
    }

    #[TestWith(['services.mosaic.api_key'])]
    #[TestWith(['services.mosaic.url'])]
    public function test_without_a_key_or_an_address_nothing_is_sent(string $setting): void
    {
        config([$setting => ' ']);
        $this->signedInCustomer();
        $id = $this->send()->json('data.restoration.id');

        $this->step(0);

        $this->assertSame('failed', $this->restoration($id)['status']);
        Http::assertNothingSent();
    }

    public function test_an_engine_that_comes_back_within_a_minute_goes_on_with_the_picture(): void
    {
        $id = $this->sendAndStart();
        foreach (range(1, 2) as $outage) {
            $this->engine->down = true;
            foreach (range(1, 5) as $step) {
                $this->step();
            }
            $this->engine->down = false;
            $this->step();
            $this->assertSame('processing', $this->restoration($id)['status']);
        }

        $this->engine->finish('ready', picture: $this->restored());
        $this->step();

        $this->assertSame('ready', $this->restoration($id)['status']);
        $this->assertCount(1, $this->engine->received);
    }

    public function test_an_engine_that_stays_away_fails_the_picture_after_a_minute(): void
    {
        $id = $this->sendAndStart();
        $this->engine->down = true;
        foreach (range(1, 6) as $step) {
            $this->step();
            $this->assertSame('processing', $this->restoration($id)['status']);
        }

        $this->step();

        $this->assertSame('failed', $this->restoration($id)['status']);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    /** It is asked for the picture and is gone: the result is not lost. */
    public function test_a_result_that_could_not_be_fetched_is_fetched_by_the_next_step(): void
    {
        $id = $this->sendAndStart();
        $this->engine->finish('ready', picture: $this->restored());
        $this->engine->meanwhile = fn () => $this->engine->down = true;
        $this->step();
        $this->assertSame('processing', $this->restoration($id)['status']);

        $this->engine->down = false;
        $this->step();

        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    public function test_a_result_that_is_no_picture_fails(): void
    {
        $id = $this->sendAndStart();
        $this->engine->finish('ready', picture: 'not a picture');

        $this->step();

        $this->assertSame(['failed', null], [$this->restoration($id)['status'], $this->restoration($id)['result_url']]);
    }

    /** Its jobs live in memory, so after a restart it does not know the picture. */
    public function test_a_restarted_engine_gets_the_picture_once_more_and_then_it_fails(): void
    {
        $id = $this->sendAndStart();
        $this->signedInCustomer('second@example.com');
        $this->send()->assertStatus(202);
        $this->signInAgain();

        $this->engine->restart();
        $this->step();
        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->assertCount(2, $this->engine->received);
        $this->assertSame($this->engine->received[0], $this->engine->received[1], 'It lost its place to a later picture.');

        $this->engine->restart();
        $this->step();
        $this->assertSame('failed', $this->restoration($id)['status']);
    }

    public function test_a_picture_that_never_ends_is_given_up_and_the_engine_is_freed(): void
    {
        $id = $this->sendAndStart();
        $this->step(660);
        $this->assertSame('processing', $this->restoration($id)['status']);

        $this->step();

        $this->assertSame('failed', $this->restoration($id)['status']);
        $this->assertSame(['job-1'], $this->engine->forgotten);
    }

    /** The worker was off for an hour: an answer that is there counts more than the time that passed. */
    public function test_a_result_that_waited_long_is_still_taken(): void
    {
        $id = $this->sendAndStart();
        $this->engine->finish('ready', picture: $this->restored());

        $this->step(3600);

        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    private function sendAndStart(): int
    {
        $this->signedInCustomer();
        $id = $this->send()->assertStatus(202)->json('data.restoration.id');
        $this->step(0);
        $this->assertSame('processing', $this->restoration($id)['status']);

        return $id;
    }

    private function signInAgain(string $email = 'customer@example.com'): void
    {
        $this->signInPortal(User::query()->where('email', $email)->sole());
    }

    /** Every job of the queue that is due some seconds later. */
    private function step(int $seconds = 10): void
    {
        $this->travel($seconds)->seconds();
        while (DB::table('jobs')->where('available_at', '<=', now()->timestamp)->whereNull('reserved_at')->exists()) {
            $this->runWorker();
        }
    }

    /** The engine's picture: easy to tell from the photo. */
    private function restored(int $width = 400, int $height = 300): string
    {
        $image = imagecreatetruecolor($width, $height);
        imagefill($image, 0, 0, 0xE0E000);

        return $this->encoded($image, 'png');
    }
}
