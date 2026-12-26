<?php

namespace App\Console\Commands;

use Database\Seeders\Demo\DemoShop;

/** Puts the demo shop back as it was built, also while the application is using it (#420). */
class ResetDemoShop extends DemoShopCommand
{
    protected $signature = 'demo:reset
        {--database= : The demo database, database/demo.sqlite when left out}
        {--as-of= : Another moment than now: a shop whose dates end on an earlier day is built again up to it}';

    protected $description = 'Put the demo shop back as it was built, or build it again when its dates end before today';

    protected function work(DemoShop $shop): bool
    {
        if ($shop->reset($this->moment())) {
            $this->info("The demo shop in {$this->path()} is back as it was built.");
        } else {
            $this->warnAboutGaps($shop);
            $this->info("The demo shop in {$this->path()} was built again, because no finished copy reaches today.");
        }

        return true;
    }
}
