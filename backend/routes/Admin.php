<?php

use App\Http\Controllers\admins\CategoryController;
use App\Http\Controllers\admins\DatabaseTableController;
use App\Http\Controllers\admins\ExpensesVendorsController;
use App\Http\Controllers\admins\PortalController;
use App\Http\Controllers\admins\SpecialRequestController;
use App\Http\Controllers\admins\StoreManagerController;
use App\Http\Controllers\FinancialReportsController;
use App\Http\Controllers\shared\ProductImageGalleryController;
use App\Http\Controllers\StockTransfers\StockTransferController;
use App\Services\restorations\RestorationRequestPictures;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Facades\Route;

Route::middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, 'portal-protected:staff', 'auth:sanctum', 'reject-personal-access-token', 'portal-csrf:staff', 'actor:admin'])->group(function (): void {
    Route::get('expenses-vendors', [ExpensesVendorsController::class, 'index']);
    Route::patch('refused-parcels/{refusal}/courier-payment', [ExpensesVendorsController::class, 'correctCourierPayment']);
    Route::patch('expenses-vendors/expenses/{expense}/correction', [ExpensesVendorsController::class, 'correctExpense']);
    Route::patch('expenses-vendors/vendor-payments/{payment}/correction', [ExpensesVendorsController::class, 'correctVendorPayment']);
    Route::patch('expenses-vendors/vendor-discounts/{discount}/correction', [ExpensesVendorsController::class, 'correctVendorDiscount']);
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
    Route::get('daily-log', [PortalController::class, 'dailyLog']);
    Route::get('analytics', [PortalController::class, 'analytics']);
    Route::get('financials', [PortalController::class, 'financials']);
    Route::get('reports/financial', [FinancialReportsController::class, 'report']);
    Route::get('treasury', [FinancialReportsController::class, 'treasury']);
    Route::get('treasury/management', [FinancialReportsController::class, 'managementTreasury']);
    Route::post('treasury/withdrawals', [FinancialReportsController::class, 'storeWithdrawal']);
    Route::post('treasury/spending', [FinancialReportsController::class, 'storeManagementSpending']);
    Route::post('treasury/deposits', [FinancialReportsController::class, 'storeManagementDeposit']);
    Route::post('treasury/funding', [FinancialReportsController::class, 'storeSiteFunding']);
    Route::post('treasury/counts', [FinancialReportsController::class, 'storeManagementCount']);
    Route::post('treasury/variance-adjustments', [FinancialReportsController::class, 'storeVarianceAdjustment']);
    Route::post('treasury/reversals', [FinancialReportsController::class, 'storeMovementReversal']);
    Route::get('treasury/counts', [FinancialReportsController::class, 'counts']);
    Route::get('treasury/counts/{count}', [FinancialReportsController::class, 'count'])->whereNumber('count');
    Route::get('users', [PortalController::class, 'users']);
    Route::post('users', [PortalController::class, 'storeUser']);
    Route::get('users/{user}', [PortalController::class, 'showUser']);
    Route::get('users/{user}/disable-impact', [PortalController::class, 'userDisableImpact'])->whereNumber('user');
    Route::put('users/{user}', [PortalController::class, 'updateUser']);
    Route::post('users/{user}/status', [PortalController::class, 'updateUserStatus']);
    Route::post('users/{user}/reset-password', [PortalController::class, 'resetUserPassword']);
    Route::get('stores', [PortalController::class, 'stores']);
    Route::post('stores', [PortalController::class, 'storeStore']);
    Route::get('stores/{store}', [PortalController::class, 'showStore']);
    Route::put('stores/{store}', [PortalController::class, 'updateStore']);
    Route::post('stores/{store}/status', [PortalController::class, 'updateStoreStatus']);
    Route::get('warehouse-allowances', [PortalController::class, 'warehouseAllowances']);
    Route::put('warehouse-allowances', [PortalController::class, 'updateWarehouseAllowances']);
    Route::put('warehouse-allowances/{product}', [PortalController::class, 'updateWarehouseAllowance']);
    Route::get('transfers', [StockTransferController::class, 'adminIndex']);
    Route::get('transfers/finished', [StockTransferController::class, 'finished']);
    Route::post('transfers', [StockTransferController::class, 'adminStore']);
    Route::post('transfers/{transfer}/ship', [StockTransferController::class, 'ship'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/receipt', [StockTransferController::class, 'receive'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/report-found', [StockTransferController::class, 'reportFound'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/resolve-found', [StockTransferController::class, 'resolveFound'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/resolve-lost', [StockTransferController::class, 'resolveLost'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/cancel', [StockTransferController::class, 'cancel'])->whereNumber('transfer');
    Route::get('branch-settlements', [PortalController::class, 'branchSettlements']);
    Route::post('branch-settlements/{settlement}/receipts', [PortalController::class, 'receiveBranchSettlement'])->whereNumber('settlement');
    Route::post('branch-settlements/{settlement}/shortfall-release', [PortalController::class, 'releaseBranchSettlementShortfall'])->whereNumber('settlement');
    Route::get('categories', [CategoryController::class, 'index']);
    Route::post('categories', [CategoryController::class, 'store']);
    Route::put('categories/reorder', [CategoryController::class, 'reorder']);
    Route::put('categories/{category}', [CategoryController::class, 'update'])->whereNumber('category');
    Route::delete('categories/{category}', [CategoryController::class, 'destroy'])->whereNumber('category');
    Route::get('products', [PortalController::class, 'products']);
    Route::post('products', [PortalController::class, 'storeProduct']);
    Route::get('products/{product}', [PortalController::class, 'showProduct']);
    Route::put('products/{product}', [PortalController::class, 'updateProduct']);
    Route::delete('products/{product}', [PortalController::class, 'destroyProduct']);
    Route::post('products/{product}/status', [PortalController::class, 'updateProductStatus']);
    Route::get('products/{product}/images', [ProductImageGalleryController::class, 'index'])->whereNumber('product');
    Route::post('products/{product}/images', [ProductImageGalleryController::class, 'store'])->whereNumber('product');
    Route::post('products/{product}/images/reorder', [ProductImageGalleryController::class, 'reorder'])->whereNumber('product');
    Route::post('products/{product}/images/{image}/primary', [ProductImageGalleryController::class, 'setPrimary'])->whereNumber(['product', 'image']);
    Route::delete('products/{product}/images/{image}', [ProductImageGalleryController::class, 'destroy'])->whereNumber(['product', 'image']);
    Route::get('online-catalog', [PortalController::class, 'onlineCatalog']);
    Route::put('online-sources/order', [PortalController::class, 'updateOnlineSourceOrder']);
    Route::put('online-sources/{store}/status', [PortalController::class, 'updateOnlineSourceStatus'])->whereNumber('store');
    Route::put('products/{product}/online-sources/{store}', [PortalController::class, 'updateProductOnlineSource'])->whereNumber(['product', 'store']);
    Route::put('products/{product}/online-visibility', [PortalController::class, 'updateProductOnlineVisibility'])->whereNumber('product');
    Route::get('product-requests', [PortalController::class, 'productRequests']);
    Route::get('product-requests/restock/{productRequest}/comparison', [PortalController::class, 'restockComparison'])->whereNumber('productRequest');
    Route::post('product-requests/restock/{productRequest}/allocations', [PortalController::class, 'allocateRestockLine'])->whereNumber('productRequest');
    Route::post('product-requests/restock/{productRequest}/{action}', [PortalController::class, 'updateRestockLine'])
        ->whereNumber('productRequest')
        ->whereIn('action', ['awaiting-purchase', 'reopen', 'complete', 'close']);
    Route::get('product-requests/locations', [PortalController::class, 'productRequestLocations']);
    Route::post('product-requests/direct-add', [PortalController::class, 'directAddProductRequest']);
    Route::post('product-requests/{productRequest}/gallery/scene', [PortalController::class, 'addProductRequestSceneToGallery'])->whereNumber('productRequest');
    Route::post('product-requests/{productRequest}/review', [PortalController::class, 'reviewProductRequest']);
    Route::get('orders', [PortalController::class, 'orders']);
    Route::get('orders/{order}', [PortalController::class, 'showOrder']);
    Route::post('orders/{order}/status', [PortalController::class, 'updateOrderStatus']);
    Route::get('order-fulfillment-tasks', [PortalController::class, 'orderFulfillmentTasks']);
    Route::post('order-fulfillment-tasks/{allocation}/handoff', [PortalController::class, 'handoffOrderFulfillmentTask']);
    Route::post('order-fulfillment-tasks/{allocation}/undo-handoff', [PortalController::class, 'undoOrderFulfillmentHandoff']);
    Route::post('order-fulfillment-tasks/{allocation}/shortage', [PortalController::class, 'reportOrderFulfillmentShortage']);
    Route::post('order-fulfillment-tasks/{allocation}/messages', [PortalController::class, 'addOrderFulfillmentMessage']);
    Route::get('coupons', [PortalController::class, 'coupons']);
    Route::get('coupons/customers', [PortalController::class, 'couponCustomers']);
    Route::post('coupons', [PortalController::class, 'storeCoupon']);
    Route::put('coupons/{audience}/{coupon}', [PortalController::class, 'updateCoupon']);
    Route::delete('coupons/{audience}/{coupon}', [PortalController::class, 'destroyCoupon']);
    Route::get('messages', [PortalController::class, 'messages']);
    Route::post('messages/{kind}/{message}/status', [PortalController::class, 'updateMessageStatus']);
    // Custom orders and wholesale requests (spec #245): the admin's board, admin only.
    Route::get('special-requests', [SpecialRequestController::class, 'index']);
    // #263: the log by week or month, `?period=2026-12|w2026-12-05` (current month by default).
    Route::get('special-requests/log', [SpecialRequestController::class, 'log']);
    Route::get('special-requests/{specialOrder}', [SpecialRequestController::class, 'show'])->whereNumber('specialOrder');
    Route::get('special-requests/{specialOrder}/pictures/{kind}', [SpecialRequestController::class, 'picture'])
        ->whereNumber('specialOrder')->whereIn('kind', RestorationRequestPictures::KINDS);
    Route::patch('special-requests/{specialOrder}/read', [SpecialRequestController::class, 'markRead'])->whereNumber('specialOrder');
    // #260: stages and the decision; a refused move is 409 with a `code`.
    Route::post('special-requests/{specialOrder}/quote', [SpecialRequestController::class, 'quote'])->whereNumber('specialOrder');
    Route::post('special-requests/{specialOrder}/accept', [SpecialRequestController::class, 'accept'])->whereNumber('specialOrder');
    Route::post('special-requests/{specialOrder}/reject', [SpecialRequestController::class, 'reject'])->whereNumber('specialOrder');
    Route::post('special-requests/{specialOrder}/close', [SpecialRequestController::class, 'close'])->whereNumber('specialOrder');
    Route::post('special-requests/{specialOrder}/advance', [SpecialRequestController::class, 'advance'])->whereNumber('specialOrder');
    Route::post('special-requests/{specialOrder}/cancel', [SpecialRequestController::class, 'cancel'])->whereNumber('specialOrder');
    Route::get('reviews', [PortalController::class, 'reviews']);
    Route::post('reviews/{source}/{review}/status', [PortalController::class, 'updateReviewStatus']);
    Route::post('reviews/{source}/{review}/reply', [PortalController::class, 'replyToReview']);
    Route::post('reviews/{source}/{review}/public-reply', [PortalController::class, 'storeReviewPublicReply'])->whereNumber('review');
    Route::delete('reviews/{source}/{review}/public-reply', [PortalController::class, 'destroyReviewPublicReply'])->whereNumber('review');
    Route::get('reviews/{source}/{review}/events', [PortalController::class, 'reviewEvents'])->whereNumber('review');
    Route::get('notifications', [PortalController::class, 'notifications']);
    Route::post('notifications/{notification}/read', [PortalController::class, 'markNotificationRead']);
    Route::post('notifications/read-all', [PortalController::class, 'markAllNotificationsRead']);
    Route::get('profile', [PortalController::class, 'profile']);
    Route::put('profile', [PortalController::class, 'updateProfile']);
    Route::put('profile/password', [PortalController::class, 'updatePassword']);
});
