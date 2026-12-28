<?php

namespace Database\Seeders\Demo;

use App\Support\BusinessDay;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Facades\Http;

/**
 * The shop of the defense in a database of its own (#420). It is built beside its final place and
 * kept there as a finished copy, so a reset only copies it back until its last day is over.
 */
final readonly class DemoShop
{
    private DemoDatabase $database;

    private DemoDatabase $finished;

    private DemoDatabase $unfinished;

    private DemoFiles $files;

    public function __construct(string $path)
    {
        $this->database = new DemoDatabase($path);
        $this->finished = new DemoDatabase($path.'.built');
        $this->unfinished = new DemoDatabase($path.'.building');
        $this->files = new DemoFiles($path.'.files');
    }

    /** Every date in the shop ends at this moment. */
    public function build(CarbonImmutable $now): void
    {
        $this->database->refuseUnlessOurs();
        $this->finished->refuseUnlessOurs();
        $this->files->refuseUnlessOurs();
        $plan = ShopPlan::fromFile();
        $names = AccountNames::read((string) config('demo.names_path'), [...array_column($plan->staff, 'email'), ...Customers::emails()]);
        if ($problems = $this->planProblems()) {
            throw new CannotBuild("The shop's plan is not complete:\n".implode("\n", $problems));
        }
        $this->leaveTheOutsideAlone();

        $this->unfinished->create($now);
        $this->files->collect(fn () => (new ShopStory($plan, $this->photos(), $names))->playUntil($now));
        $this->finished->delete();
        $this->unfinished->moveTo($this->finished);
        $this->putInPlace();
        $this->database->connect();
    }

    /** @return bool whether the finished copy was enough: it can be of this day, or built the evening before for the next one */
    public function reset(CarbonImmutable $now): bool
    {
        $this->database->refuseUnlessOurs();
        $builtAt = $this->finished->builtAt();
        if ($builtAt === null || BusinessDay::containing($builtAt)->date() < BusinessDay::containing($now)->date()) {
            $this->build($now);

            return false;
        }
        $this->putInPlace();

        return true;
    }

    /** @return list<string> each photo or text the plan still needs */
    public function planProblems(): array
    {
        return ShopPlan::fromFile()->problems($this->photos());
    }

    /** @return list<string> what does not agree or is missing in the built shop */
    public function problems(): array
    {
        return $this->inBuiltShop(fn (): array => [
            ...array_map(
                fn (array $difference): string => "{$difference['store']}, {$difference['what']}: {$difference['expected']} expected, {$difference['found']} found.",
                app(ShopBooks::class)->differences(),
            ),
            ...app(ShopStates::class)->problems(),
            ...app(ShopSections::class)->problems(),
        ]);
    }

    /** @return array<string, array{year: int, least: int, today: int, everyDay: bool, waiting: ?int}> how much work each section of the built shop shows */
    public function sections(): array
    {
        return $this->inBuiltShop(fn (): array => app(ShopSections::class)->counts());
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $work
     * @return T
     */
    private function inBuiltShop(Closure $work): mixed
    {
        if (! $this->database->exists()) {
            throw new CannotBuild("There is no demo shop in {$this->database->path}. Build it with demo:build.");
        }
        $this->database->refuseUnlessOurs();
        $this->database->connect();

        // A shop built for tomorrow morning holds rows that are still to come on this machine's clock.
        return Carbon::withTestNow(max(CarbonImmutable::now(), $this->database->builtAt()), $work);
    }

    private function photos(): ProductPhotos
    {
        return app(ProductPhotos::class, ['folder' => (string) config('demo.photos_path'), 'kept' => $this->database->path.'.photos']);
    }

    private function putInPlace(): void
    {
        $this->files->publish();
        $this->finished->copyTo($this->database);
    }

    /**
     * The machine's own settings can hold real keys. Nothing here sends an email, reaches a paid
     * service or tells a running application about what is being built.
     */
    private function leaveTheOutsideAlone(): void
    {
        config([
            'mail.default' => 'array',
            'mail.queue_connection' => null,
            'queue.default' => 'null',
            'queue.connections.null' => ['driver' => 'null'],
            'broadcasting.default' => 'null',
            // Without a key the shop's saves tell no search engine.
            'product_search.key' => '',
            'cache.default' => 'array',
            'cache.limiter' => null,
            'cache.stores.file' => ['driver' => 'array'],
            'services.chatbot.url' => '',
            'services.scene.url' => '',
            'services.visual_search.url' => null,
            'services.typesafe.api_key' => '',
        ]);
        Http::preventStrayRequests();
    }
}
