<?php

use App\Services\reviews\ReviewEmotionAnalyser;
use App\Services\search\ProductSearchIndex;
use App\Services\shared\ArabicNameTranslator;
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
    ->when(fn (): bool => ArabicNameTranslator::enabled());

// The same for category names (#327).
Schedule::command('categories:translate-names')
    ->hourly()
    ->when(fn (): bool => ArabicNameTranslator::enabled());

// The same for branch names, addresses and descriptions (#366); also queues the existing branches after a deploy.
Schedule::command('branches:translate-texts')
    ->hourly()
    ->when(fn (): bool => ArabicNameTranslator::enabled());

// Saves bring the search index up to date by themselves (ADR 0062). This also fills it after a
// deploy, and covers a change that was written past the models.
Schedule::command('products:sync-search')
    ->hourly()
    ->when(fn (): bool => ProductSearchIndex::configured());

// Analyses the reviews Jev could not answer for (ADR 0052). `npm run dev` runs no
// scheduler: run the command by hand there after an outage.
Schedule::command('reviews:analyse-pending')
    ->hourly()
    ->when(fn (): bool => app(ReviewEmotionAnalyser::class)->available());

// Deletes product-less pending marketing scene drafts (from the staff page or the add window) that
// no product request or direct addition took within a day
// (ADR 0011). `npm run dev` runs no scheduler: run the command by hand there.
Schedule::command('marketing-scenes:prune-drafts')
    ->hourly();

// Starts a line of restorations that lost its job, and deletes pictures whose restoration is gone (ADR 0060).
// `npm run dev` runs no scheduler: there it runs once at each start (tools/dev/database.mjs), and later the
// customer's own page starts the line.
Schedule::command('restorations:tidy')
    ->everyFiveMinutes();
