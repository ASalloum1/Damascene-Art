<?php

namespace App\Console\Commands;

use Database\Seeders\Demo\DemoShop;

/** Builds the shop of the defense in a database of its own (#420). */
class BuildDemoShop extends DemoShopCommand
{
    protected $signature = 'demo:build
        {--database= : The demo database, database/demo.sqlite when left out}
        {--as-of= : The moment the shop\'s dates end at, now when left out}';

    protected $description = 'Build the demo shop in its own database, with dates that end today';

    protected function work(DemoShop $shop): bool
    {
        $shop->build($this->moment());
        $this->warnAboutGaps($shop);
        $this->info("The demo shop is in {$this->path()}.");

        return true;
    }
}
