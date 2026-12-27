<?php

namespace App\Console\Commands;

use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Database\Seeders\Demo\CannotBuild;
use Database\Seeders\Demo\DemoShop;
use Illuminate\Console\Command;

/** What the commands of the demo shop share (#420). None of them uses the application's own database. */
abstract class DemoShopCommand extends Command
{
    public function handle(): int
    {
        try {
            return $this->work(new DemoShop($this->path())) ? self::SUCCESS : self::FAILURE;
        } catch (CannotBuild $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }

    /** @return bool whether the command did what it is for */
    abstract protected function work(DemoShop $shop): bool;

    protected function path(): string
    {
        return $this->option('database') ?: database_path('demo.sqlite');
    }

    protected function moment(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->option('as-of') ?: 'now', BusinessDay::timezone());
    }

    /** A shop with a gap can still be shown, so a build only warns about it. */
    protected function warnAboutGaps(DemoShop $shop): void
    {
        foreach ($shop->problems() as $problem) {
            $this->warn($problem);
        }
    }
}
