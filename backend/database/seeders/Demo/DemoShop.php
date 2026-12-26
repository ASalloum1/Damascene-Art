<?php

namespace Database\Seeders\Demo;

use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * The shop of the defense in a database of its own (#420). It is built beside its final place and
 * kept there as a finished copy, so a reset on the same day only copies it back.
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
        $plan = ShopPlan::fromFile();
        $photos = app(ProductPhotos::class, ['folder' => (string) config('demo.photos_path'), 'kept' => $this->database->path.'.photos']);
        if ($problems = $plan->problems($photos)) {
            throw new RuntimeException("The shop's plan is not complete:\n".implode("\n", $problems));
        }
        $this->leaveTheOutsideAlone();

        $this->unfinished->create(BusinessDay::containing($now)->date());
        $this->files->collect(fn () => (new ShopStory($plan, $photos))->playUntil($now));
        $this->finished->delete();
        $this->unfinished->moveTo($this->finished);
        $this->putInPlace();
        $this->database->connect();
    }

    /** @return bool whether the finished copy of the day was enough */
    public function reset(CarbonImmutable $now): bool
    {
        $this->database->refuseUnlessOurs();
        if ($this->finished->builtOn() !== BusinessDay::containing($now)->date()) {
            $this->build($now);

            return false;
        }
        $this->putInPlace();

        return true;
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
