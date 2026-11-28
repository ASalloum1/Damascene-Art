<?php

use App\Http\Controllers\FinancialReportsController;
use App\Http\Controllers\OnlineManagers\PortalController;
use App\Http\Controllers\StockTransfers\StockTransferController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'reject-scan-token', 'actor:online-manager'])->group(function (): void {
    Route::get('dashboard', [PortalController::class, 'dashboard']);
    Route::get('settlements', [PortalController::class, 'settlements']);
    Route::get('reports/financial', [FinancialReportsController::class, 'report']);
    Route::get('treasury', [FinancialReportsController::class, 'treasury']);
    Route::post('treasury/counts', [FinancialReportsController::class, 'storeCount']);
    Route::post('settlements', [PortalController::class, 'sendSettlement']);
    Route::get('notifications', [PortalController::class, 'notifications']);
    Route::post('notifications/{notification}/read', [PortalController::class, 'markNotificationRead'])->whereNumber('notification');
    Route::post('notifications/read-all', [PortalController::class, 'markAllNotificationsRead']);
    Route::get('return-requests', [PortalController::class, 'returnRequests']);
    Route::post('return-followups/{visitItem}/close', [PortalController::class, 'closeReturnFollowup']);
    Route::get('profile', [PortalController::class, 'profile']);
    Route::put('profile', [PortalController::class, 'updateProfile']);
    Route::put('profile/password', [PortalController::class, 'updatePassword']);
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
    Route::get('product-requests/{productRequest}/link-preview/{product}', [PortalController::class, 'productRequestLinkPreview'])->whereNumber(['productRequest', 'product']);
    Route::post('product-requests/{productRequest}/review', [PortalController::class, 'reviewProductRequest']);
    Route::get('reviews', [PortalController::class, 'reviews']);
    Route::post('reviews/{source}/{review}/status', [PortalController::class, 'updateReviewStatus']);
    Route::post('reviews/{source}/{review}/reply', [PortalController::class, 'replyToReview']);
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
