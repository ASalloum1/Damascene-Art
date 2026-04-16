<?php

use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'actor:store-manager'])->group(function (): void {
    // Store manager API routes go here.
});
