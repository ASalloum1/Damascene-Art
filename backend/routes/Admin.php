<?php

use App\Http\Controllers\admins\DatabaseTableController;
use App\Http\Controllers\admins\StoreManagerController;
use Illuminate\Support\Facades\Route;

Route::get('tables', [DatabaseTableController::class, 'index']);
Route::post('tables', [DatabaseTableController::class, 'store']);
Route::post('insert', [DatabaseTableController::class, 'insert']);

Route::middleware(['auth:sanctum', 'actor:admin'])->group(function (): void {
    Route::post('store-managers', [StoreManagerController::class, 'store']);
});
