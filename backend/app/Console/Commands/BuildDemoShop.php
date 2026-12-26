<?php

namespace App\Console\Commands;

use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Database\Seeders\Demo\CannotBuild;
use Database\Seeders\Demo\DemoShop;
use Illuminate\Console\Command;

/** Builds the shop of the defense in a database of its own (#420). It never uses the application's database. */
class BuildDemoShop extends Command
{
    protected $signature = 'demo:build
        {--database= : The demo database, database/demo.sqlite when left out}
        {--as-of= : The moment the shop\'s dates end at, now when left out}';

    protected $description = 'Build the demo shop in its own database, with dates that end today';

    public function handle(): int
    {
        try {
            $path = $this->option('database') ?: database_path('demo.sqlite');
            (new DemoShop($path))->build(CarbonImmutable::parse($this->option('as-of') ?: 'now', BusinessDay::timezone()));
        } catch (CannotBuild $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
        $this->info("The demo shop is in {$path}.");

        return self::SUCCESS;
    }
}
