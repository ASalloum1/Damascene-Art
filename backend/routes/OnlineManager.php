<?php

use App\Http\Controllers\OnlineManagers\PortalController;
use App\Http\Controllers\StockTransfers\StockTransferController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'actor:online-manager'])->group(function (): void {
    Route::get('profile', [PortalController::class, 'profile']);
    Route::get('products', [PortalController::class, 'products']);
    Route::put('sources/order', [PortalController::class, 'updateSourceOrder']);
    Route::put('sources/{store}/status', [PortalController::class, 'updateSourceStatus']);
    Route::put('products/{product}/sources/{store}', [PortalController::class, 'updateProductSource']);
    Route::get('transfers', [StockTransferController::class, 'managerIndex']);
    Route::post('transfers', [StockTransferController::class, 'managerStore']);
    Route::post('transfers/{transfer}/ship', [StockTransferController::class, 'ship'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/receipt', [StockTransferController::class, 'receive'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/report-found', [StockTransferController::class, 'reportFound'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/resolve-found', [StockTransferController::class, 'resolveFound'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/resolve-lost', [StockTransferController::class, 'resolveLost'])->whereNumber('transfer');
});
