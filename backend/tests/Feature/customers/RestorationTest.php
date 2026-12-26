<?php

namespace Tests\Feature\customers;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\SendsRestorations;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/** #414: a customer sends a photo of a mosaic box with the damage painted on it, and what they can do with it then. */
class RestorationTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    private const LID = [[0.2, 0.2], [0.8, 0.25], [0.75, 0.8], [0.15, 0.7]];

    private FakeMosaicEngine $engine;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
        $this->engine = new FakeMosaicEngine;
        $this->freezeSecond();
        $this->signedInCustomer();
        $this->withHeader('Accept-Language', 'ar');
    }

    public function test_a_photo_and_its_painted_damage_are_taken_at_once_and_wait_for_their_turn(): void
    {
        $sent = $this->send()->assertStatus(202)->json('data.restoration');

        $this->assertSame('queued', $sent['status']);
        $this->assertSame([400, 300], [$sent['width'], $sent['height']]);
        $this->assertNull($sent['reason']);
        $this->assertNull($sent['damage_share']);
        $this->assertNull($sent['proposal_url']);
        $this->assertSame($sent, $this->restoration($sent['id']));
        $this->assertSame('red green / blue yellow', $this->seenIn($this->picture($sent['photo_url'])));
        $mask = $this->picture($sent['mask_url']);
        $this->assertSame([400, 300], [imagesx($mask), imagesy($mask)]);
        $this->assertSame('black black / black black', $this->seenIn($mask));
        $this->assertSame([], $this->engine->received, 'The answer waited for the engine.');
    }

    public function test_the_customer_points_at_the_corners_that_the_engine_did_not_find(): void
    {
        $id = $this->askedForCorners();

        $given = $this->giveCorners($id, self::LID)->assertStatus(202)->json('data.restoration');

        $this->assertSame(['queued', self::LID, null], [$given['status'], $given['corners'], $given['finished_at']]);
        $this->step(0);
        $this->assertSame('processing', $this->restoration($id)['status']);
        // The engine counts pixels: 400 x 300.
        $this->assertEqualsWithDelta([[80, 60], [320, 75], [300, 240], [60, 210]], $this->engine->received[1]['corners'], 0.01);
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->assertSame('ready', $this->restoration($id)['status']);
        $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.left_today', config('services.mosaic.per_day') - 1);
    }

    /** The engine is never asked to look for the box again, so this answer would be its mistake. */
    #[TestWith(['corners_not_found'])]
    #[TestWith(['image_unsuitable'])]
    public function test_nobody_is_asked_for_corners_twice(string $code): void
    {
        $id = $this->askedForCorners();
        $this->giveCorners($id, self::LID)->assertStatus(202);
        $this->step(0);
        $this->engine->finish($code);

        $this->step();

        $this->assertSame(['rejected', 'image_unsuitable'], [$this->restoration($id)['status'], $this->restoration($id)['reason']]);
    }

    /** @return array<string, array{mixed, int}> */
    public static function corners(): array
    {
        $octagon = array_map(fn (int $eighth): array => [0.5 + 0.3 * cos($eighth * M_PI / 4), 0.5 + 0.3 * sin($eighth * M_PI / 4)], range(0, 7));

        return [
            'an octagon' => [$octagon, 202],
            'counter-clockwise, from another corner' => [array_reverse(self::LID), 202],
            'the edges of the photo' => [[[0, 0], [1, 0], [1, 1], [0, 1]], 202],
            'nothing' => [null, 422],
            'a word' => ['corners', 422],
            'three points' => [array_slice(self::LID, 0, 3), 422],
            'five points' => [array_slice($octagon, 0, 5), 422],
            'outside the photo' => [[[0.2, 0.2], [1.01, 0.2], [0.8, 0.8], [0.2, 0.8]], 422],
            'pixels' => [[[80, 60], [320, 75], [300, 240], [60, 210]], 422],
            'words' => [[['0.2', '0.2'], ['0.8', '0.2'], ['0.8', '0.8'], ['0.2', '0.8']], 422],
            'a point with three numbers' => [[[0.2, 0.2, 0], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]], 422],
            'one point inside the others' => [[[0.2, 0.2], [0.8, 0.2], [0.5, 0.35], [0.5, 0.9]], 422],
            'the same point twice' => [[[0.2, 0.2], [0.2, 0.2], [0.8, 0.8], [0.2, 0.8]], 422],
            'two corners almost on one spot' => [[[0.2, 0.2], [0.21, 0.2], [0.8, 0.8], [0.2, 0.8]], 422],
            'a lid as small as a dot' => [[[0.5, 0.5], [0.55, 0.5], [0.55, 0.55], [0.5, 0.55]], 422],
        ];
    }

    #[DataProvider('corners')]
    public function test_corners_that_outline_no_lid_are_asked_for_again(mixed $corners, int $status): void
    {
        $id = $this->askedForCorners();

        $answer = $this->giveCorners($id, $corners)->assertStatus($status);

        if ($status === 422) {
            $answer->assertExactJson(['error_code' => 'corners_invalid', 'message' => trans('restorations.corners_invalid', locale: 'ar')]);
            $this->assertSame('needs_corners', $this->restoration($id)['status']);
        }
    }

    public function test_a_failed_picture_is_repeated_for_free(): void
    {
        $id = $this->sendAndStart();
        $this->engine->restart();
        $this->step();
        $this->engine->finish('error', ['damage_share' => 0.2]);
        $this->step();
        $this->assertSame('failed', $this->restoration($id)['status']);

        $again = $this->postJson("/api/customers/restorations/{$id}/retry")->assertStatus(202)->json('data.restoration');

        $this->assertSame(['queued', null, null], [$again['status'], $again['damage_share'], $again['finished_at']]);
        // It is a new run: a restarted engine gets the picture once more, as the first time.
        $this->step(0);
        $this->engine->restart();
        $this->step();
        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->assertSame('ready', $this->restoration($id)['status']);
        $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.left_today', config('services.mosaic.per_day') - 1);
    }

    public function test_a_repeated_picture_keeps_its_corners(): void
    {
        $id = $this->askedForCorners();
        $this->giveCorners($id, self::LID)->assertStatus(202);
        $this->engine->down = true;
        $this->step(0);
        $this->engine->down = false;

        $this->postJson("/api/customers/restorations/{$id}/retry")->assertStatus(202)->assertJsonPath('data.restoration.corners', self::LID);
        $this->step(0);

        $this->assertCount(4, $this->engine->received[1]['corners']);
    }

    /** What each state allows. */
    #[TestWith(['queued', 409, 409])]
    #[TestWith(['processing', 409, 409])]
    #[TestWith(['needs_corners', 202, 409])]
    #[TestWith(['ready', 409, 409])]
    #[TestWith(['rejected', 409, 409])]
    #[TestWith(['failed', 409, 202])]
    public function test_corners_and_a_repeat_are_taken_only_in_their_state(string $status, int $corners, int $retry): void
    {
        $id = $this->send()->json('data.restoration.id');
        foreach ([['corners', $corners, 'corners_not_expected'], ['retry', $retry, 'retry_not_possible']] as [$action, $expected, $code]) {
            DB::table('restorations')->update(['status' => $status]);

            $answer = $this->postJson("/api/customers/restorations/{$id}/{$action}", ['corners' => self::LID])->assertStatus($expected);

            if ($expected === 409) {
                $answer->assertExactJson(['error_code' => $code, 'message' => trans('restorations.'.$code, locale: 'ar')]);
                $this->assertSame($status, $this->restoration($id)['status']);
            }
        }
    }

    public function test_an_older_picture_waits_while_another_is_in_preparation(): void
    {
        $cornerless = $this->askedForCorners();
        $failed = $this->sendAndStart();
        $this->engine->finish('error');
        $this->step();
        $this->send()->assertStatus(202);

        foreach ([$this->giveCorners($cornerless, self::LID), $this->postJson("/api/customers/restorations/{$failed}/retry")] as $answer) {
            $answer->assertStatus(409)->assertJsonPath('error_code', 'restoration_in_progress');
        }
        $this->assertSame('needs_corners', $this->restoration($cornerless)['status']);
        $this->assertSame('failed', $this->restoration($failed)['status']);
    }

    public function test_every_refusal_has_a_sentence_in_both_languages(): void
    {
        $sentences = array_map(fn (string $language): array => require lang_path($language.'/restorations.php'), ['ar' => 'ar', 'en' => 'en']);

        $this->assertSame(array_keys($sentences['ar']), array_keys($sentences['en']));
        foreach ($sentences as $language => $all) {
            $this->assertDoesNotMatchRegularExpression('/[٠-٩—]/u', implode(' ', $all));
            $this->assertCount(count($all), preg_grep($language === 'ar' ? '/\p{Arabic}/u' : '/^[ -~]+$/', $all));
        }
    }

    private function askedForCorners(): int
    {
        $id = $this->sendAndStart();
        $this->engine->finish('corners_not_found');
        $this->step();
        $this->assertSame('needs_corners', $this->restoration($id)['status']);

        return $id;
    }

    private function giveCorners(int $id, mixed $corners): TestResponse
    {
        return $this->postJson("/api/customers/restorations/{$id}/corners", ['corners' => $corners]);
    }
}
