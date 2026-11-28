<?php

use App\Http\Middleware\BootstrapPortalSession;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Facades\Route;

foreach (['customers' => 'customer', 'staff' => 'staff'] as $path => $scope) {
    Route::get($path.'/csrf-cookie', fn () => response()->noContent())
        ->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, BootstrapPortalSession::class.':'.$scope])
        ->name($path.'.csrf-cookie');
}
