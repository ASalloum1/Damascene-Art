<?php

use App\Http\Controllers\StoreManagers\PortalController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'actor:store-manager'])->group(function (): void {
    Route::get('pos/products', [PortalController::class, 'posProducts']);
    Route::post('pos/sales', [PortalController::class, 'confirmPosSale']);
    Route::get('dashboard', [PortalController::class, 'dashboard']);
    Route::get('inventory', [PortalController::class, 'inventory']);
    Route::get('reports', [PortalController::class, 'reports']);
    Route::get('products', [PortalController::class, 'products']);
    Route::post('products', [PortalController::class, 'storeProduct']);
    Route::get('products/{product}', [PortalController::class, 'showProduct']);
    Route::put('products/{product}', [PortalController::class, 'updateProduct']);
    Route::delete('products/{product}', [PortalController::class, 'destroyProduct']);
    Route::post('products/{product}/status', [PortalController::class, 'updateProductStatus']);
    Route::get('orders', [PortalController::class, 'orders']);
    Route::get('orders/{order}', [PortalController::class, 'showOrder']);
    Route::post('orders/{order}/status', [PortalController::class, 'updateOrderStatus']);
    Route::get('reviews', [PortalController::class, 'reviews']);
    Route::post('reviews/{source}/{review}/status', [PortalController::class, 'updateReviewStatus']);
    Route::get('messages', [PortalController::class, 'messages']);
    Route::post('messages/{kind}/{message}/status', [PortalController::class, 'updateMessageStatus']);
    Route::get('notifications', [PortalController::class, 'notifications']);
    Route::post('notifications/{notification}/read', [PortalController::class, 'markNotificationRead']);
    Route::post('notifications/read-all', [PortalController::class, 'markAllNotificationsRead']);
    Route::get('profile', [PortalController::class, 'profile']);
    Route::put('profile', [PortalController::class, 'updateProfile']);
    Route::put('profile/password', [PortalController::class, 'updatePassword']);
});
