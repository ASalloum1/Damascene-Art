<?php

namespace App\Console\Commands;

use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Database\Seeders\Demo\CannotBuild;
use Database\Seeders\Demo\DemoShop;
use Illuminate\Console\Command;

/** Puts the demo shop back as it was built, also while the application is using it (#420). */
class ResetDemoShop extends Command
{
    protected $signature = 'demo:reset
        {--database= : The demo database, database/demo.sqlite when left out}
        {--as-of= : The moment the shop\'s dates end at, now when left out}';

    protected $description = 'Put the demo shop back as it was built, or build it again when its dates end before today';

    public function handle(): int
    {
        try {
            $path = $this->option('database') ?: database_path('demo.sqlite');
            $restored = (new DemoShop($path))->reset(CarbonImmutable::parse($this->option('as-of') ?: 'now', BusinessDay::timezone()));
        } catch (CannotBuild $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
        $this->info($restored
            ? "The demo shop in {$path} is back as it was built today."
            : "The demo shop in {$path} was built again, so its dates end today.");

        return self::SUCCESS;
    }
}
