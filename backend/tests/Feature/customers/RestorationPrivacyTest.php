<?php

namespace Tests\Feature\customers;

use App\Models\Restoration;
use App\Models\User;
use App\Services\messaging\BroadcastChannelGrantService;
use Closure;
use Illuminate\Broadcasting\Broadcasters\NullBroadcaster;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\Concerns\SendsRestorations;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/** #414: a customer's pictures are theirs alone, and "delete" leaves nothing of them. */
class RestorationPrivacyTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    private FakeMosaicEngine $engine;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Storage::fake('public');
        config(['queue.default' => 'database', 'services.mosaic.per_minute' => 100]);
        $this->engine = new FakeMosaicEngine;
        $this->freezeSecond();
    }

    public function test_nobody_but_the_owner_reaches_a_picture(): void
    {
        $this->signedInCustomer();
        $this->sendAndStart();
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $id = Restoration::query()->sole()->id;
        $before = Restoration::query()->sole()->getRawOriginal();
        $requests = [
            ['GET', ''], ['POST', ''], ['GET', "/{$id}"], ['GET', "/{$id}/pictures/photo"], ['GET', "/{$id}/pictures/mask"], ['GET', "/{$id}/pictures/result"],
            ['POST', "/{$id}/corners"], ['POST', "/{$id}/retry"], ['DELETE', "/{$id}"],
        ];

        $this->signedInCustomer('other@example.com');
        foreach (array_slice($requests, 2) as [$method, $path]) {
            $this->json($method, '/api/customers/restorations'.$path)->assertNotFound()->assertJsonPath('error_code', 'not_found');
        }
        $this->getJson('/api/customers/restorations')->assertOk()->assertJsonPath('data.restorations', []);

        [$manager] = $this->createStoreManagerWithStore();
        foreach ([$this->createAdmin(), $manager] as $staff) {
            $this->signInPortal($staff);
            foreach ($requests as [$method, $path]) {
                $this->json($method, '/api/customers/restorations'.$path)->assertUnauthorized();
            }
        }
        $this->unencryptedCookies = [];
        auth()->forgetGuards();
        foreach ($requests as [$method, $path]) {
            $this->json($method, '/api/customers/restorations'.$path)->assertUnauthorized();
        }

        $this->assertSame($before, Restoration::query()->sole()->getRawOriginal());
        $this->assertCount(3, Storage::disk('local')->allFiles());
    }

    public function test_a_picture_has_no_public_address_and_no_copy_in_a_cache(): void
    {
        $this->signedInCustomer();
        $sent = $this->send()->json('data.restoration');

        foreach (['photo' => 'image/jpeg', 'mask' => 'image/png'] as $kind => $type) {
            $this->get($sent[$kind.'_url'])->assertOk()
                ->assertHeader('Content-Type', $type)
                ->assertHeader('Cache-Control', 'no-store, private')
                ->assertHeader('X-Content-Type-Options', 'nosniff');
        }
        $this->get("/api/customers/restorations/{$sent['id']}/pictures/result")->assertNotFound();
        $this->get("/api/customers/restorations/{$sent['id']}/pictures/folder")->assertNotFound();
        $this->assertSame([], Storage::disk('public')->allFiles());
        foreach (Storage::disk('local')->allFiles() as $file) {
            $this->assertContains($this->get('/storage/'.$file)->getStatusCode(), [403, 404]);
        }
        $this->assertStringNotContainsString(Restoration::query()->sole()->folder, json_encode($sent));
    }

    #[TestWith(['queued'])]
    #[TestWith(['processing'])]
    #[TestWith(['needs_corners'])]
    #[TestWith(['ready'])]
    #[TestWith(['rejected'])]
    #[TestWith(['failed'])]
    public function test_delete_leaves_nothing_of_a_picture(string $status): void
    {
        $this->signedInCustomer('other@example.com');
        $this->sendAndStart();
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $others = Storage::disk('local')->allFiles();
        $this->signedInCustomer();
        $id = $this->inState($status);

        $this->deleteJson("/api/customers/restorations/{$id}")->assertOk()->assertExactJson(['message' => 'Restoration deleted.']);

        $this->getJson("/api/customers/restorations/{$id}")->assertNotFound();
        $this->get("/api/customers/restorations/{$id}/pictures/photo")->assertNotFound();
        $this->deleteJson("/api/customers/restorations/{$id}")->assertNotFound();
        $this->getJson('/api/customers/restorations')->assertJsonPath('data.restorations', [])
            // Deleting gives no picture of the day back.
            ->assertJsonPath('data.limits.left_today', 9);
        $this->assertSame($others, Storage::disk('local')->allFiles());
        $this->assertSame(1, Restoration::query()->count());
        $this->step(20);
        $this->assertNull($this->engine->running());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
    }

    /** The owner deletes while the queue has the picture in its hands: at each of its calls to the engine. */
    #[TestWith(['submitted'])]
    #[TestWith(['asked about'])]
    #[TestWith(['fetched'])]
    public function test_a_picture_deleted_in_the_middle_of_a_step_does_not_come_back(string $moment): void
    {
        $this->signedInCustomer();
        $id = $moment === 'submitted' ? $this->send()->json('data.restoration.id') : $this->sendAndStart();
        $delete = fn () => $this->deleteJson("/api/customers/restorations/{$id}")->assertOk();
        if ($moment !== 'submitted') {
            $this->engine->finish('ready', picture: $this->restored());
        }
        $this->engine->meanwhile = $moment === 'fetched' ? fn () => $this->engine->meanwhile = $delete : $delete;

        $this->step($moment === 'submitted' ? 0 : 10);

        $this->assertNull($this->engine->meanwhile, 'The step did not get that far.');
        $this->assertSame(0, Restoration::query()->count());
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertSame([], $this->engine->jobs, 'The engine still has it.');
        $this->step(20);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    /** The request does not wait for the engine. The queue tells it, and again if it does not answer. */
    public function test_the_engine_is_told_to_stop_after_the_delete(): void
    {
        $this->signedInCustomer();
        $id = $this->sendAndStart();
        $this->signedInCustomer('next@example.com');
        $next = $this->send()->json('data.restoration.id');
        $this->signInPortal(User::query()->where('email', 'customer@example.com')->sole());
        $this->engine->down = true;

        $this->deleteJson("/api/customers/restorations/{$id}")->assertOk();
        $this->assertSame('job-1', $this->engine->running());
        DB::table('jobs')->where('payload', 'like', '%AdvanceRestorations%')->update(['available_at' => now()->addMinutes(10)->timestamp]);
        $this->step(1);
        $this->engine->down = false;
        $this->step(30);

        $this->assertSame(['job-1'], $this->engine->forgotten);
        $this->step(600);
        $this->assertSame('processing', Restoration::query()->find($next)->status->value);
    }

    /** One message per change, to the owner's open pages only, with nothing of the picture in it. */
    public function test_every_change_reaches_the_owners_pages_and_no_others(): void
    {
        $this->signInPortal($this->createAdmin());
        $this->signedInCustomer('other@example.com');
        $user = $this->signedInCustomer();
        $heard = $this->listen();

        $id = $this->sendAndStart();
        // Somebody asks again, and the engine is away for a moment: no change of state.
        $this->step();
        $this->engine->down = true;
        $this->step();
        $this->engine->down = false;
        $this->step();
        $this->engine->finish('corners_not_found');
        $this->step();
        $this->postJson("/api/customers/restorations/{$id}/corners", ['corners' => [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]]])->assertStatus(202);
        $this->engine->down = true;
        $this->step(0);
        $this->engine->down = false;
        $this->postJson("/api/customers/restorations/{$id}/retry")->assertStatus(202);
        $this->step(0);
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->deleteJson("/api/customers/restorations/{$id}")->assertOk();

        $this->assertSame(
            ['queued', 'processing', 'needs_corners', 'queued', 'failed', 'queued', 'processing', 'ready'],
            array_column(array_column($heard->messages, 'payload'), 'status'),
        );
        $channels = array_map(fn (string $name): string => 'private-'.$name, app(BroadcastChannelGrantService::class)->notificationChannelsForUser($user));
        $this->assertCount(1, $channels);
        foreach ($heard->messages as ['channels' => $to, 'event' => $event, 'payload' => $payload]) {
            $this->assertSame($channels, $to);
            $this->assertSame('restoration.updated', $event);
            $this->assertSame(['id', 'status'], array_keys(array_diff_key($payload, ['socket' => null])));
            $this->assertSame($id, $payload['id']);
        }
    }

    public function test_a_broken_live_connection_changes_nothing(): void
    {
        $this->signedInCustomer();
        $this->listen(fn () => throw new RuntimeException('Reverb is down.'));

        $id = $this->sendAndStart();
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();

        $this->assertSame('ready', $this->restoration($id)['status']);
        $this->picture($this->restoration($id)['result_url']);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    public function test_the_log_names_the_picture_by_its_id_alone(): void
    {
        $logged = [];
        Log::listen(function (MessageLogged $message) use (&$logged): void {
            $logged[] = $message->message.json_encode($message->context);
        });
        $this->signedInCustomer();
        $id = $this->sendAndStart();
        $this->engine->finish('error', ['detail' => 'boundary']);
        $this->step();
        $folder = Restoration::query()->sole()->folder;
        Storage::disk('local')->deleteDirectory('restorations/'.$folder);
        $this->postJson("/api/customers/restorations/{$id}/retry")->assertStatus(202);
        $this->step(0);

        $this->assertSame('failed', $this->restoration($id)['status']);
        $this->assertCount(2, $logged);
        $this->assertStringContainsString('"restoration_id":'.$id, $logged[0]);
        $this->assertStringContainsString('boundary', $logged[0]);
        $this->assertStringContainsString('"restoration_id":'.$id, $logged[1]);
        $this->assertStringNotContainsString($folder, implode($logged));
    }

    private function inState(string $status): int
    {
        if ($status === 'queued') {
            return $this->send()->json('data.restoration.id');
        }
        $id = $this->sendAndStart();
        $end = ['needs_corners' => 'corners_not_found', 'ready' => 'ready', 'rejected' => 'image_unsuitable', 'failed' => 'error'][$status] ?? null;
        if ($end !== null) {
            $this->engine->finish($end, picture: $status === 'ready' ? $this->restored() : null);
            $this->step();
        }
        $this->assertSame($status, $this->restoration($id)['status']);

        return $id;
    }

    /** What goes to the open pages from now on. */
    private function listen(?Closure $instead = null): object
    {
        $network = new class($instead) extends NullBroadcaster
        {
            /** @var list<array{channels: list<string>, event: string, payload: array<string, mixed>}> */
            public array $messages = [];

            public function __construct(private readonly ?Closure $instead) {}

            public function broadcast(array $channels, $event, array $payload = []): void
            {
                if ($this->instead !== null) {
                    ($this->instead)();
                }
                $this->messages[] = ['channels' => array_map(strval(...), $channels), 'event' => $event, 'payload' => $payload];
            }
        };
        Broadcast::extend('listening', fn () => $network);
        config(['broadcasting.default' => 'listening', 'broadcasting.connections.listening' => ['driver' => 'listening']]);

        return $network;
    }
}
