<?php

namespace App\Console\Commands;

use Database\Seeders\Demo\DemoShop;

/** Says whether the demo shop can be shown (#420): its plan, its figures and what its pages must hold. */
class CheckDemoShop extends DemoShopCommand
{
    protected $signature = 'demo:check {--database= : The demo database, database/demo.sqlite when left out}';

    protected $description = 'Name each photo or text the plan of the demo shop still needs, and what is wrong in the built shop';

    protected function work(DemoShop $shop): bool
    {
        // The plan comes first: a shop cannot be built, and checked, without its photos and texts.
        $problems = $shop->planProblems();
        if ($problems === []) {
            $sections = $shop->sections();
            $this->table(['Section', 'In the year', 'Today', 'Waits'], array_map(
                fn (string $section, array $count): array => [$section, $count['year'], $count['today'], $count['waiting'] ?? '-'], array_keys($sections), $sections,
            ));
            $problems = $shop->problems();
        }
        foreach ($problems as $problem) {
            $this->error($problem);
        }
        if ($problems === []) {
            $this->info('The demo shop is complete, and its figures agree.');
        }

        return $problems === [];
    }
}
