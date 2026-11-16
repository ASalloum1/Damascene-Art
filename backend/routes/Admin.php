<?php

use App\Http\Controllers\admins\DatabaseTableController;
use App\Http\Controllers\admins\ExpensesVendorsController;
use App\Http\Controllers\admins\PortalController;
use App\Http\Controllers\admins\StoreManagerController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'actor:admin'])->group(function (): void {
    Route::get('expenses-vendors', [ExpensesVendorsController::class, 'index']);
    Route::patch('expenses-vendors/expenses/{expense}/correction', [ExpensesVendorsController::class, 'correctExpense']);
    Route::patch('expenses-vendors/vendor-payments/{payment}/correction', [ExpensesVendorsController::class, 'correctVendorPayment']);
    Route::patch('expenses-vendors/vendor-notes/{note}/correction', [ExpensesVendorsController::class, 'correctVendorNote']);

    // Database inspector: a local development tool. In every other environment
    // the routes are not registered, so they answer 404 like any unknown path.
    if (app()->environment('local')) {
        Route::get('tables', [DatabaseTableController::class, 'index']);
        Route::post('tables', [DatabaseTableController::class, 'store']);
        Route::post('insert', [DatabaseTableController::class, 'insert']);
    }

    Route::post('store-managers', [StoreManagerController::class, 'store']);
    Route::get('dashboard', [PortalController::class, 'dashboard']);
    Route::get('analytics', [PortalController::class, 'analytics']);
    Route::get('financials', [PortalController::class, 'financials']);
    Route::get('users', [PortalController::class, 'users']);
    Route::post('users', [PortalController::class, 'storeUser']);
    Route::get('users/{user}', [PortalController::class, 'showUser']);
    Route::put('users/{user}', [PortalController::class, 'updateUser']);
    Route::post('users/{user}/status', [PortalController::class, 'updateUserStatus']);
    Route::post('users/{user}/reset-password', [PortalController::class, 'resetUserPassword']);
    Route::get('stores', [PortalController::class, 'stores']);
    Route::post('stores', [PortalController::class, 'storeStore']);
    Route::get('stores/{store}', [PortalController::class, 'showStore']);
    Route::put('stores/{store}', [PortalController::class, 'updateStore']);
    Route::post('stores/{store}/status', [PortalController::class, 'updateStoreStatus']);
    Route::get('warehouse-allowances', [PortalController::class, 'warehouseAllowances']);
    Route::put('warehouse-allowances/{product}', [PortalController::class, 'updateWarehouseAllowance']);
    Route::get('products', [PortalController::class, 'products']);
    Route::post('products', [PortalController::class, 'storeProduct']);
    Route::get('products/{product}', [PortalController::class, 'showProduct']);
    Route::put('products/{product}', [PortalController::class, 'updateProduct']);
    Route::delete('products/{product}', [PortalController::class, 'destroyProduct']);
    Route::post('products/{product}/status', [PortalController::class, 'updateProductStatus']);
    Route::get('product-requests', [PortalController::class, 'productRequests']);
    Route::get('product-requests/locations', [PortalController::class, 'productRequestLocations']);
    Route::post('product-requests/direct-add', [PortalController::class, 'directAddProductRequest']);
    Route::post('product-requests/{productRequest}/review', [PortalController::class, 'reviewProductRequest']);
    Route::get('orders', [PortalController::class, 'orders']);
    Route::get('orders/{order}', [PortalController::class, 'showOrder']);
    Route::post('orders/{order}/status', [PortalController::class, 'updateOrderStatus']);
    Route::get('coupons', [PortalController::class, 'coupons']);
    Route::post('coupons', [PortalController::class, 'storeCoupon']);
    Route::put('coupons/{audience}/{coupon}', [PortalController::class, 'updateCoupon']);
    Route::delete('coupons/{audience}/{coupon}', [PortalController::class, 'destroyCoupon']);
    Route::get('messages', [PortalController::class, 'messages']);
    Route::post('messages/{kind}/{message}/status', [PortalController::class, 'updateMessageStatus']);
    Route::get('reviews', [PortalController::class, 'reviews']);
    Route::post('reviews/{source}/{review}/status', [PortalController::class, 'updateReviewStatus']);
    Route::get('notifications', [PortalController::class, 'notifications']);
    Route::post('notifications/{notification}/read', [PortalController::class, 'markNotificationRead']);
    Route::post('notifications/read-all', [PortalController::class, 'markAllNotificationsRead']);
    Route::get('profile', [PortalController::class, 'profile']);
    Route::put('profile', [PortalController::class, 'updateProfile']);
    Route::put('profile/password', [PortalController::class, 'updatePassword']);
});
