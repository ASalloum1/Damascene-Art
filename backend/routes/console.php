<?php

use App\Services\shared\ProductNameTranslator;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('product-images:sync-visual-search')
    ->everyMinute();

Schedule::command('product-images:cleanup')
    ->everyMinute();

// Retries product name translations that failed or were saved while the chatbot service
// was down (ADR 0038). Each queued job calls the model once.
Schedule::command('products:translate-names')
    ->hourly()
    ->when(fn (): bool => ProductNameTranslator::enabled());

// Deletes add-window scene drafts that no product request or direct addition took within a day
// (ADR 0011). `npm run dev` runs no scheduler: run the command by hand there.
Schedule::command('marketing-scenes:prune-drafts')
    ->hourly();
