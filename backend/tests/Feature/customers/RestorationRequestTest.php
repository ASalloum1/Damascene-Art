<?php

namespace Tests\Feature\customers;

use App\Models\SystemNotification;
use App\Services\restorations\RestorationRequestService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\SendsRestorations;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/**
 * #415: a customer sends one of their restorations to the store, or only a photo and what is broken in words.
 * It arrives as a custom order that carries its own pictures.
 */
class RestorationRequestTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    private FakeMosaicEngine $engine;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Storage::fake('public');
        config(['queue.default' => 'database']);
        $this->engine = new FakeMosaicEngine;
        $this->freezeSecond();
    }

    public function test_a_finished_restoration_arrives_as_a_custom_order_with_its_three_pictures(): void
    {
        $this->signedInCustomer();
        $attempt = $this->inState('ready');

        $request = $this->sendToStore(['restoration_id' => $attempt, 'note' => 'The corner fell off.'])->assertCreated()->json('data.special_order');

        $this->assertSame('custom', $request['type']);
        $this->assertSame('pending', $request['customer_status']);
        $this->assertSame('The corner fell off.', $request['restoration']['note']);
        $this->assertTrue($request['restoration']['has_proposal']);
        $this->assertSame(['original', 'marked', 'proposal'], array_column($request['restoration']['pictures'], 'kind'));
        // Nothing of an ordinary custom order is asked for, so nothing is made up either.
        $this->assertSame([], $request['items']);
        $this->assertSame([null, null, null], [$request['budget'], $request['photo_url'], $request['legacy']]);

        [$original, $marked, $proposal] = array_map($this->picture(...), array_column($request['restoration']['pictures'], 'url'));
        $this->assertSame('red green / blue yellow', $this->seenIn($original));
        $this->assertSame('yellow yellow / yellow yellow', $this->seenIn($proposal));
        // Marked on the photo itself: the corners are as they were, the middle is not.
        $this->assertSame('red green / blue yellow', $this->seenIn($marked));
        $middle = fn ($image): int => imagecolorat($image, 195, 145);
        $this->assertNotEquals($middle($original), $middle($marked));
    }

    #[TestWith(['rejected'])]
    #[TestWith(['failed'])]
    #[TestWith(['needs_corners'])]
    public function test_a_restoration_without_a_proposal_can_be_sent_too(string $status): void
    {
        $this->signedInCustomer();

        $request = $this->sendToStore(['restoration_id' => $this->inState($status)])->assertCreated()->json('data.special_order');

        $this->assertFalse($request['restoration']['has_proposal']);
        $this->assertSame(['original', 'marked'], array_column($request['restoration']['pictures'], 'kind'));
        $this->assertNull($request['restoration']['note']);
        $this->get("/api/customers/special-orders/{$request['id']}/pictures/proposal")->assertNotFound();
    }

    #[TestWith(['queued'])]
    #[TestWith(['processing'])]
    public function test_a_restoration_in_preparation_cannot_be_sent_yet(string $status): void
    {
        $this->signedInCustomer();

        $this->sendToStore(['restoration_id' => $this->inState($status)])
            ->assertConflict()->assertJsonPath('error_code', 'restoration_not_finished');

        $this->assertNothingWasSent();
    }

    public function test_a_customer_who_cannot_paint_sends_a_photo_and_the_damage_in_words(): void
    {
        $this->signedInCustomer();
        config(['services.mosaic.per_day' => 0]);

        $request = $this->sendPhoto(note: 'العميل: كسر في الزاوية اليمنى.')->assertCreated()->json('data.special_order');

        $this->assertSame('العميل: كسر في الزاوية اليمنى.', $request['restoration']['note']);
        $this->assertFalse($request['restoration']['has_proposal']);
        $this->assertSame(['original'], array_column($request['restoration']['pictures'], 'kind'));
        $this->assertSame('red green / blue yellow', $this->seenIn($this->picture($request['restoration']['pictures'][0]['url'])));
        // It never went to the engine, and is no restoration of the customer's.
        $this->assertSame([], $this->getJson('/api/customers/restorations')->json('data.restorations'));
        Http::assertNothingSent();
    }

    /** The painting of a customer whose picture cannot become a restoration: too much of it is painted, or the day's pictures are used up. */
    public function test_a_customer_who_painted_sends_the_painting_with_the_photo(): void
    {
        $this->signedInCustomer();
        config(['services.mosaic.per_day' => 0]);

        $request = $this->sendToStore([...$this->photoAndWords(), 'note' => null, 'mask' => $this->mask(share: 0.7)])
            ->assertCreated()->json('data.special_order.restoration');

        $this->assertNull($request['note']);
        $this->assertFalse($request['has_proposal']);
        $this->assertSame(['original', 'marked'], array_column($request['pictures'], 'kind'));
        [$original, $marked] = array_map($this->picture(...), array_column($request['pictures'], 'url'));
        $this->assertSame('red green / blue yellow', $this->seenIn($original));
        $middle = fn ($image): int => imagecolorat($image, 195, 145);
        $this->assertNotEquals($middle($original), $middle($marked));
        $this->assertSame([], $this->getJson('/api/customers/restorations')->json('data.restorations'));
        Http::assertNothingSent();
    }

    /** By the rules of a restoration's painting, and never left out in silence. */
    public function test_a_painting_that_does_not_fit_the_photo_is_refused(): void
    {
        $this->signedInCustomer();
        $refused = [
            'mask_empty' => $this->mask(share: 0),
            'mask_size_mismatch' => $this->mask(300, 400),
            'mask_unreadable' => $this->file('mask.png', 'not a picture'),
            'mask_required' => 'not a file',
        ];

        foreach ($refused as $code => $mask) {
            $this->sendToStore([...$this->photoAndWords(), 'mask' => $mask])->assertUnprocessable()->assertJsonPath('error_code', $code);
        }

        $this->assertNothingWasSent();
    }

    public function test_a_restoration_brings_its_own_photo_and_painting(): void
    {
        $this->signedInCustomer();
        $attempt = $this->inState('ready');

        foreach ([['photo' => $this->photo()], ['mask' => $this->mask()], ['mask' => 'not a file']] as $extra) {
            $this->sendToStore(['restoration_id' => $attempt, ...$extra])->assertUnprocessable()->assertJsonPath('error_code', 'request_invalid');
        }

        $this->assertNothingWasSent();
    }

    /** @param  array<string, mixed>  $change */
    #[TestWith([['note' => null], 'note_required'])]
    #[TestWith([['note' => '   '], 'note_required'])]
    #[TestWith([['note' => ['a', 'list']], 'request_invalid'])]
    #[TestWith([['photo' => null], 'photo_required'])]
    #[TestWith([['request_key' => null], 'request_invalid'])]
    #[TestWith([['request_key' => 'pressed-once'], 'request_invalid'])]
    #[TestWith([['restoration_id' => 1], 'request_invalid'])]
    public function test_a_photo_without_what_belongs_to_it_is_refused(array $change, string $code): void
    {
        $this->signedInCustomer();

        $this->sendToStore([...$this->photoAndWords(), ...$change])->assertUnprocessable()->assertJsonPath('error_code', $code);

        $this->assertNothingWasSent();
    }

    public function test_a_note_is_no_longer_than_its_limit(): void
    {
        $this->signedInCustomer();
        $longest = str_repeat('ك', RestorationRequestService::NOTE_MAX);
        $this->sendPhoto(note: $longest.'ك')->assertUnprocessable()
            ->assertJsonPath('error_code', 'note_too_long')->assertJsonPath('message', 'The note is longer than '.RestorationRequestService::NOTE_MAX.' characters. Shorten it.');
        $attempt = $this->inState('ready');
        $this->sendToStore(['restoration_id' => $attempt, 'note' => $longest.'ك'])
            ->assertUnprocessable()->assertJsonPath('error_code', 'note_too_long');
        $this->assertNothingWasSent();

        $this->sendPhoto(note: $longest)->assertCreated();
    }

    #[TestWith(['twelve'])]
    #[TestWith([['1']])]
    #[TestWith([0])]
    public function test_a_restoration_that_is_no_number_is_refused(mixed $id): void
    {
        $this->signedInCustomer();

        $this->sendToStore(['restoration_id' => $id])->assertUnprocessable()->assertJsonPath('error_code', 'request_invalid');
    }

    public function test_a_file_that_is_no_photo_is_refused(): void
    {
        $this->signedInCustomer();

        $this->sendToStore([...$this->photoAndWords(), 'photo' => $this->file('photo.jpg', 'not a picture')])
            ->assertUnprocessable()->assertJsonPath('error_code', 'photo_unsupported');

        $this->assertNothingWasSent();
    }

    public function test_the_same_restoration_is_sent_once(): void
    {
        $this->signedInCustomer();
        $attempt = $this->inState('ready');
        $this->assertNull($this->restoration($attempt)['request_id']);

        $first = $this->sendToStore(['restoration_id' => $attempt, 'note' => 'First.'])->assertCreated()->json('data.special_order');
        $second = $this->sendToStore(['restoration_id' => $attempt, 'note' => 'Second.'])->assertOk()->json('data.special_order');

        $this->assertSame($first, $second);
        $this->assertOneRequest($first['id']);
        // The page offers it no more, and leads to the request.
        $this->assertSame($first['id'], $this->restoration($attempt)['request_id']);
        $this->assertSame([$first['id']], array_column($this->getJson('/api/customers/restorations')->json('data.restorations'), 'request_id'));
    }

    public function test_the_same_form_is_sent_once(): void
    {
        $this->signedInCustomer();
        $key = (string) Str::uuid();

        $first = $this->sendPhoto('The lid is broken.', $key)->assertCreated()->json('data.special_order');
        $second = $this->sendPhoto('The lid is broken.', $key)->assertOk()->json('data.special_order');

        $this->assertSame($first, $second);
        $this->assertOneRequest($first['id']);
        $this->sendPhoto('Another box.')->assertCreated();
    }

    /** The keys come from browsers: two customers may arrive with the same one, and neither gets the other's request. */
    public function test_a_form_key_belongs_to_its_customer(): void
    {
        $key = (string) Str::uuid();
        $this->signedInCustomer('first@example.com');
        $first = $this->sendPhoto('Mine.', $key)->assertCreated()->json('data.special_order.id');
        $this->signedInCustomer('second@example.com');

        $this->assertNotSame($first, $this->sendPhoto('Mine too.', $key)->assertCreated()->json('data.special_order.id'));
    }

    public function test_the_request_keeps_its_pictures_when_the_customer_deletes_the_restoration(): void
    {
        $this->signedInCustomer();
        $attempt = $this->inState('ready');
        $request = $this->sendToStore(['restoration_id' => $attempt])->assertCreated()->json('data.special_order');

        $this->deleteJson("/api/customers/restorations/{$attempt}")->assertOk();
        $this->travel(2)->hours();
        $this->artisan('restorations:tidy')->assertSuccessful();

        $this->assertSame([], Storage::disk('local')->directories('restorations'));
        $this->assertSame($request, $this->getJson("/api/customers/special-orders/{$request['id']}")->assertOk()->json('data.special_order'));
        foreach (array_column($request['restoration']['pictures'], 'url') as $url) {
            $this->assertSame(400, imagesx($this->picture($url)));
        }
        // Pressed again on a page that was open all the time: still the same request.
        $this->sendToStore(['restoration_id' => $attempt])->assertOk()->assertJsonPath('data.special_order.id', $request['id']);
    }

    /** SQLite starts from the highest number left when a later migration builds a table again. */
    public function test_a_new_restoration_with_the_number_of_a_deleted_one_is_not_taken_for_it(): void
    {
        $this->signedInCustomer();
        $first = $this->inState('ready');
        $request = $this->sendToStore(['restoration_id' => $first, 'note' => 'The chest.'])->assertCreated()->json('data.special_order.id');
        $this->deleteJson("/api/customers/restorations/{$first}")->assertOk();
        Schema::table('restorations', fn (Blueprint $table) => $table->string('reason', 41)->nullable()->change());

        $second = $this->inState('ready');

        $this->assertSame($first, $second);
        $this->assertNull($this->restoration($second)['request_id']);
        $this->assertSame([null], array_column($this->getJson('/api/customers/restorations')->json('data.restorations'), 'request_id'));
        $new = $this->sendToStore(['restoration_id' => $second, 'note' => 'The tray.'])->assertCreated()->json('data.special_order.id');
        $this->assertNotSame($request, $new);
        $this->assertSame($new, $this->restoration($second)['request_id']);
        $this->sendToStore(['restoration_id' => $second])->assertOk()->assertJsonPath('data.special_order.id', $new);
        // Deleted too: the page that shows it knows only its number.
        $this->deleteJson("/api/customers/restorations/{$second}")->assertOk();
        $this->sendToStore(['restoration_id' => $second])->assertOk()->assertJsonPath('data.special_order.id', $new);
    }

    /** A request that broke off between its files and its row. */
    public function test_pictures_without_a_request_are_deleted_after_an_hour(): void
    {
        $this->signedInCustomer();
        $this->sendPhoto('Mine.')->assertCreated();
        Storage::disk('local')->put('restoration-requests/broken-off/original.jpg', 'x');
        $this->artisan('restorations:tidy')->assertSuccessful();
        $this->assertCount(2, Storage::disk('local')->directories('restoration-requests'));

        $this->travel(2)->hours();
        $this->artisan('restorations:tidy')->assertSuccessful();

        $this->assertCount(1, Storage::disk('local')->directories('restoration-requests'));
        $this->assertFalse(Storage::disk('local')->exists('restoration-requests/broken-off/original.jpg'));
    }

    /** What the customer adds to the restoration later does not reach a request that the store has already read. */
    public function test_a_restoration_repeated_after_sending_changes_nothing_in_the_request(): void
    {
        $this->signedInCustomer();
        $attempt = $this->inState('failed');
        $request = $this->sendToStore(['restoration_id' => $attempt])->assertCreated()->json('data.special_order');

        $this->postJson("/api/customers/restorations/{$attempt}/retry")->assertStatus(202);
        $this->step(0);
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();

        $this->assertSame('ready', $this->restoration($attempt)['status']);
        $this->assertSame($request, $this->getJson("/api/customers/special-orders/{$request['id']}")->json('data.special_order'));
    }

    public function test_another_customers_restoration_cannot_be_sent(): void
    {
        $this->signedInCustomer('owner@example.com');
        $attempt = $this->inState('ready');
        $this->signedInCustomer('stranger@example.com');

        $this->sendToStore(['restoration_id' => $attempt])->assertNotFound()->assertJsonPath('error_code', 'not_found');
        $this->sendToStore(['restoration_id' => 999])->assertNotFound()->assertJsonPath('error_code', 'not_found');

        $this->assertNothingWasSent();
    }

    /** Sent already, so there is a request to find: it must not be shown to anybody else either. */
    public function test_another_customers_sent_restoration_gives_nothing_away(): void
    {
        $this->signedInCustomer('owner@example.com');
        $attempt = $this->inState('ready');
        $this->sendToStore(['restoration_id' => $attempt])->assertCreated();
        $this->signedInCustomer('stranger@example.com');

        $this->sendToStore(['restoration_id' => $attempt])->assertNotFound()->assertJsonPath('error_code', 'not_found');
    }

    public function test_a_photo_that_php_drops_is_answered_like_one_that_is_too_large(): void
    {
        $this->signedInCustomer();

        $this->call('POST', '/api/customers/restoration-requests', server: [
            'HTTP_ACCEPT' => 'application/json', 'CONTENT_LENGTH' => (string) (PHP_INT_MAX),
        ])->assertStatus(413)->assertJsonPath('error_code', 'photo_too_large');
    }

    public function test_too_many_attempts_in_a_minute_are_refused(): void
    {
        config(['services.mosaic.per_minute' => 1]);
        $this->signedInCustomer();
        $this->sendPhoto('One.')->assertCreated();

        $this->sendPhoto('Two.')->assertTooManyRequests()->assertJsonPath('error_code', 'rate_limited');
    }

    private function assertOneRequest(int $id): void
    {
        $this->assertSame([$id], array_column($this->getJson('/api/customers/special-orders')->assertOk()->json('data.special_orders'), 'id'));
        $this->assertSame(1, SystemNotification::query()->count());
        $this->assertCount(1, Storage::disk('local')->directories('restoration-requests'));
    }

    private function assertNothingWasSent(): void
    {
        $this->assertSame([], $this->getJson('/api/customers/special-orders')->assertOk()->json('data.special_orders'));
        $this->assertSame(0, SystemNotification::query()->count());
        $this->assertSame([], Storage::disk('local')->directories('restoration-requests'));
    }

    private function sendPhoto(string $note, ?string $key = null): TestResponse
    {
        return $this->sendToStore([...$this->photoAndWords(), 'note' => $note, 'request_key' => $key ?? (string) Str::uuid()]);
    }

    /** @return array<string, mixed> */
    private function photoAndWords(): array
    {
        return ['photo' => $this->photo(), 'note' => 'The lid is broken.', 'request_key' => (string) Str::uuid()];
    }

    /** @param  array<string, mixed>  $body */
    private function sendToStore(array $body): TestResponse
    {
        return $this->post('/api/customers/restoration-requests', $body, ['Accept' => 'application/json']);
    }
}
