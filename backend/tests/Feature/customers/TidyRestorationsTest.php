<?php

namespace Tests\Feature\customers;

use App\Models\Restoration;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\SendsRestorations;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/** #414: what a scheduler does for the restorations on a server that runs one. */
class TidyRestorationsTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
        new FakeMosaicEngine;
        $this->freezeSecond();
        $this->signedInCustomer();
    }

    /** A request or a delete that broke off in the middle leaves pictures that no customer can reach or delete. */
    public function test_pictures_that_belong_to_no_restoration_are_deleted(): void
    {
        $disk = Storage::disk('local');
        $this->send()->assertStatus(202);
        $kept = 'restorations/'.Restoration::query()->sole()->folder;
        foreach (['old' => 61, 'fresh' => 1] as $folder => $minutes) {
            $disk->put("restorations/{$folder}/photo.jpg", 'photo');
            touch($disk->path("restorations/{$folder}"), time() - 60 * $minutes);
        }
        touch($disk->path($kept), time() - 86400);
        $disk->put('elsewhere/old.txt', 'kept');
        touch($disk->path('elsewhere'), time() - 86400);

        $this->artisan('restorations:tidy')->assertSuccessful();

        $this->assertEqualsCanonicalizing([$kept, 'restorations/fresh'], $disk->directories('restorations'));
        $this->assertCount(2, $disk->files($kept));
        $this->assertTrue($disk->exists('elsewhere/old.txt'));
    }

    public function test_a_stopped_line_is_started_again(): void
    {
        $id = $this->send()->json('data.restoration.id');
        DB::table('jobs')->delete();
        $this->artisan('restorations:tidy')->assertSuccessful();
        $this->assertSame(0, DB::table('jobs')->count());

        $this->travel(151)->seconds();
        $this->artisan('restorations:tidy')->assertSuccessful();
        $this->step(0);

        $this->assertSame('processing', $this->restoration($id)['status']);
    }

    public function test_it_runs_every_five_minutes(): void
    {
        $event = collect($this->app->make(Schedule::class)->events())->sole(fn (Event $event): bool => str_contains((string) $event->command, 'restorations:tidy'));

        $this->assertSame('*/5 * * * *', $event->expression);
    }
}
