<?php

use App\Http\Controllers\OnlineManagers\PortalController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'actor:online-manager'])->group(function (): void {
    Route::get('profile', [PortalController::class, 'profile']);
    Route::get('orders', [PortalController::class, 'orders']);
    Route::get('orders/{order}', [PortalController::class, 'showOrder']);
    Route::post('orders/{order}/allocations/{allocation}/receive', [PortalController::class, 'receiveOrderAllocation']);
    Route::post('orders/{order}/allocations/{allocation}/replace', [PortalController::class, 'replaceOrderAllocation']);
    Route::post('orders/{order}/allocations/{allocation}/messages', [PortalController::class, 'addOrderFulfillmentMessage']);
    Route::post('orders/{order}/cancel', [PortalController::class, 'cancelOrder']);
    Route::post('orders/{order}/ship', [PortalController::class, 'shipOrder']);
    Route::get('products', [PortalController::class, 'products']);
    Route::get('product-requests', [PortalController::class, 'productRequests']);
    Route::post('product-requests/direct-add', [PortalController::class, 'directAddProductRequest']);
    Route::post('product-requests/{productRequest}/review', [PortalController::class, 'reviewProductRequest']);
    Route::put('sources/order', [PortalController::class, 'updateSourceOrder']);
    Route::put('sources/{store}/status', [PortalController::class, 'updateSourceStatus']);
    Route::put('products/{product}/sources/{store}', [PortalController::class, 'updateProductSource']);
});
