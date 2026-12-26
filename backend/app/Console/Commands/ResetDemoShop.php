<?php

namespace App\Console\Commands;

use Database\Seeders\Demo\DemoShop;

/** Puts the demo shop back as it was built, also while the application is using it (#420). */
class ResetDemoShop extends DemoShopCommand
{
    protected $signature = 'demo:reset
        {--database= : The demo database, database/demo.sqlite when left out}
        {--as-of= : The moment the shop\'s dates end at, now when left out}';

    protected $description = 'Put the demo shop back as it was built, or build it again when its dates end before today';

    protected function work(DemoShop $shop): bool
    {
        if ($shop->reset($this->moment())) {
            $this->info("The demo shop in {$this->path()} is back as it was built today.");
        } else {
            $this->warnAboutGaps($shop);
            $this->info("The demo shop in {$this->path()} was built again, so its dates end today.");
        }

        return true;
    }
}
