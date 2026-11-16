<?php

use App\Http\Controllers\StockTransfers\StockTransferController;
use App\Http\Controllers\StoreManagers\ExpensesVendorsController;
use App\Http\Controllers\StoreManagers\PortalController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'actor:store-manager'])->group(function (): void {
    Route::get('expenses-vendors', [ExpensesVendorsController::class, 'index']);
    Route::post('expenses', [ExpensesVendorsController::class, 'storeExpense']);
    Route::post('vendor-invoices', [ExpensesVendorsController::class, 'storeInvoice']);
    Route::post('vendor-invoices/{invoice}/payments', [ExpensesVendorsController::class, 'storePayment']);
    Route::post('vendor-invoices/{invoice}/notes', [ExpensesVendorsController::class, 'storeNote']);
    Route::post('vendor-invoices/{invoice}/discounts', [ExpensesVendorsController::class, 'storeDiscount']);
    Route::patch('vendor-invoices/{invoice}/status', [ExpensesVendorsController::class, 'updateInvoiceStatus']);
    Route::get('pos/products', [PortalController::class, 'posProducts']);
    Route::post('pos/sales', [PortalController::class, 'confirmPosSale']);
    Route::get('dashboard', [PortalController::class, 'dashboard']);
    Route::get('inventory', [PortalController::class, 'inventory']);
    Route::get('reports', [PortalController::class, 'reports']);
    Route::get('products', [PortalController::class, 'products']);
    Route::get('products/{product}', [PortalController::class, 'showProduct']);
    Route::post('product-requests', [PortalController::class, 'storeProductRequest']);
    Route::get('product-requests', [PortalController::class, 'productRequests']);
    Route::get('orders', [PortalController::class, 'orders']);
    Route::get('orders/{order}', [PortalController::class, 'showOrder']);
    Route::post('orders/{order}/status', [PortalController::class, 'updateOrderStatus']);
    Route::get('order-fulfillment-tasks', [PortalController::class, 'orderFulfillmentTasks']);
    Route::post('order-fulfillment-tasks/{allocation}/handoff', [PortalController::class, 'handoffOrderFulfillmentTask']);
    Route::post('order-fulfillment-tasks/{allocation}/shortage', [PortalController::class, 'reportOrderFulfillmentShortage']);
    Route::post('order-fulfillment-tasks/{allocation}/messages', [PortalController::class, 'addOrderFulfillmentMessage']);
    Route::get('reviews', [PortalController::class, 'reviews']);
    Route::post('reviews/{source}/{review}/status', [PortalController::class, 'updateReviewStatus']);
    Route::get('messages', [PortalController::class, 'messages']);
    Route::post('messages/{kind}/{message}/status', [PortalController::class, 'updateMessageStatus']);
    Route::get('notifications', [PortalController::class, 'notifications']);
    Route::post('notifications/{notification}/read', [PortalController::class, 'markNotificationRead']);
    Route::post('notifications/read-all', [PortalController::class, 'markAllNotificationsRead']);
    Route::get('transfers', [StockTransferController::class, 'managerIndex']);
    Route::post('transfers', [StockTransferController::class, 'managerStore']);
    Route::post('transfers/{transfer}/ship', [StockTransferController::class, 'ship'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/receipt', [StockTransferController::class, 'receive'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/report-found', [StockTransferController::class, 'reportFound'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/resolve-found', [StockTransferController::class, 'resolveFound'])->whereNumber('transfer');
    Route::post('transfers/{transfer}/resolve-lost', [StockTransferController::class, 'resolveLost'])->whereNumber('transfer');
    Route::get('profile', [PortalController::class, 'profile']);
    Route::put('profile', [PortalController::class, 'updateProfile']);
    Route::put('profile/password', [PortalController::class, 'updatePassword']);
});
