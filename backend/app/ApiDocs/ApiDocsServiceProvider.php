<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Scramble;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class ApiDocsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        if (! self::canReadTheCode()) {
            return;
        }
        // Scramble's own page loads its viewer from the internet (its docs.blade.php). Ours is below.
        Scramble::ignoreDefaultRoutes();

        // One reader for the whole document, so each source file is parsed once.
        $this->app->scoped(AppCode::class);
    }

    public function boot(): void
    {
        if (! self::canReadTheCode()) {
            return;
        }
        Route::middleware(DevelopmentOnly::class)->controller(ReferencePage::class)->name('api-docs.')->group(function (): void {
            Route::get('docs/api', 'page')->name('page');
            Route::get('docs/api.json', 'document')->name('document');
            Route::get('docs/api/viewer.js', 'viewer')->name('viewer');
        });
        $this->commands([ExportApiReference::class]);
    }

    /** `composer install --no-dev` leaves Scramble out, so a production server has no reference at all. */
    private static function canReadTheCode(): bool
    {
        return class_exists(Scramble::class);
    }
}
