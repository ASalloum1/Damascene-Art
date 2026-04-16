<?php

use App\Http\Controllers\admins\StoreManagerController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'actor:admin'])->group(function (): void {
    Route::post('store-managers', [StoreManagerController::class, 'store']);
});
