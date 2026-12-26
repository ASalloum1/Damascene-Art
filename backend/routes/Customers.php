<?php

use App\Http\Controllers\Auth\CustomerPasswordResetController;
use App\Http\Controllers\customers\AddressController;
use App\Http\Controllers\customers\BranchController;
use App\Http\Controllers\customers\CartController;
use App\Http\Controllers\customers\CategoryController;
use App\Http\Controllers\customers\ContactUsController;
use App\Http\Controllers\customers\PortalController;
use App\Http\Controllers\customers\ProductCartController;
use App\Http\Controllers\customers\ProductController;
use App\Http\Controllers\customers\ProfilePhotoController;
use App\Http\Controllers\customers\RestorationController;
use App\Http\Controllers\customers\RestorationRequestController;
use App\Http\Controllers\customers\ReviewController;
use App\Http\Controllers\customers\SpecialOrderController;
use App\Http\Controllers\customers\WishListController;
use App\Http\Controllers\Messaging\CustomerBroadcastAuthController;
use App\Http\Controllers\Messaging\CustomerSupportConversationController;
use App\Http\Controllers\SceneController;
use App\Services\restorations\RestorationRequestPictures;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Facades\Route;

Route::get('branches', [BranchController::class, 'index']);
Route::get('categories', [CategoryController::class, 'index']);
Route::get('products', [ProductController::class, 'index']);
Route::post('products/details', [ProductController::class, 'show']);
Route::get('products/{product}/similar', [PortalController::class, 'similarProducts'])->whereNumber('product');
Route::get('products/{product}/reviews', [ReviewController::class, 'productReviews'])->whereNumber('product');
Route::get('store-feedback/highlights', [ReviewController::class, 'storeHighlights']);
Route::post('products/by-category', [ProductController::class, 'indexByCategory']);
Route::get('search', [PortalController::class, 'search']);
Route::get('categories/{category}/products', [PortalController::class, 'categoryProducts']);

Route::middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, 'portal-protected:customer', 'auth:sanctum', 'reject-personal-access-token', 'portal-csrf:customer', 'actor:customers'])->group(function (): void {
    Route::get('scene/themes', [SceneController::class, 'themes'])->middleware('throttle:30,1')->name('customers.scene.themes');
    Route::get('scene/customer-edits', [SceneController::class, 'recentCustomerEdits'])->middleware('throttle:scene-customer-edit-list')->name('customers.scene.customer-edits.index');
    Route::post('scene/customer-edit', [SceneController::class, 'storeCustomerEdit'])->middleware('throttle:scene-customer-edit')->name('customers.scene.customer-edit.store');
    Route::post('scene/customer-edit/{sceneEdit}/used-in-order', [SceneController::class, 'markUsedInOrder'])->whereNumber('sceneEdit')->middleware('throttle:30,1')->name('customers.scene.customer-edit.used-in-order');
    Route::get('products/{product}/reviews/mine', [ReviewController::class, 'myProductReview'])->whereNumber('product');
    Route::post('products/{product}/reviews', [ReviewController::class, 'submitProductReview'])->whereNumber('product')->middleware('throttle:20,1');
    Route::get('reviews/mine', [ReviewController::class, 'myReviews']);
    Route::get('store-feedback/pending', [ReviewController::class, 'pendingStoreFeedback']);
    Route::post('store-feedback', [ReviewController::class, 'submitStoreFeedback'])->middleware('throttle:20,1');
    Route::get('account', [PortalController::class, 'account']);
    Route::get('profile', [PortalController::class, 'showProfile']);
    Route::put('profile', [PortalController::class, 'updateProfile'])->middleware('throttle:email-change');
    Route::delete('profile/pending-email', [PortalController::class, 'cancelEmailChange']);
    Route::put('profile/password', [PortalController::class, 'updatePassword']);
    Route::post('profile/password-link', [CustomerPasswordResetController::class, 'requestOwnLink'])->middleware('throttle:account-email');
    Route::post('profile/photo', [ProfilePhotoController::class, 'store'])->middleware('throttle:20,1');
    Route::delete('profile/photo', [ProfilePhotoController::class, 'destroy'])->middleware('throttle:20,1');
    Route::post('profile/photo/google', [ProfilePhotoController::class, 'takeFromGoogle'])->middleware('throttle:20,1');
    Route::get('cart-summary', [PortalController::class, 'cartSummary']);
    Route::post('checkout/quote', [PortalController::class, 'checkoutQuote']);
    Route::get('orders', [PortalController::class, 'orders']);
    Route::get('orders/latest', [CartController::class, 'indexLatestOrders']);
    Route::get('orders/{cart}', [PortalController::class, 'showOrder']);
    Route::post('orders/{cart}/invoice', [PortalController::class, 'resendInvoice']);
    Route::post('orders/{cart}/return-requests', [PortalController::class, 'createReturnRequest']);
    Route::get('orders/{cart}/tracking', [PortalController::class, 'trackOrder']);
    Route::post('checkout', [PortalController::class, 'checkout']);
    Route::get('carts/in-progres', [CartController::class, 'showInProgress']);
    Route::get('carts/rate-feedbacks', [CartController::class, 'indexRateFeedbacks']);
    Route::post('carts/apply-coupon', [CartController::class, 'applyCoupon']);
    Route::post('carts/remove-coupon', [CartController::class, 'removeCoupon']);
    Route::get('addresses', [AddressController::class, 'index']);
    Route::post('addresses', [AddressController::class, 'store']);
    Route::post('addresses/delete', [AddressController::class, 'destroy']);
    Route::put('addresses/{address}', [AddressController::class, 'update'])->whereNumber('address');
    Route::get('wish-lists', [WishListController::class, 'index']);
    Route::post('product-carts', [ProductCartController::class, 'store']);
    Route::post('product-carts/delete', [ProductCartController::class, 'destroy']);
    Route::post('product-carts/plus-one', [ProductCartController::class, 'increment']);
    Route::post('product-carts/minus-one', [ProductCartController::class, 'decrement']);
    Route::post('wish-lists', [WishListController::class, 'store']);
    Route::delete('wish-lists/{wishList}', [WishListController::class, 'destroy'])->whereNumber('wishList');
    Route::post('contact-us', [ContactUsController::class, 'store']);
    Route::get('special-orders', [SpecialOrderController::class, 'index']);
    Route::get('special-orders/{specialOrder}', [SpecialOrderController::class, 'show'])->whereNumber('specialOrder');
    Route::post('special-orders', [SpecialOrderController::class, 'store']);
    Route::get('special-orders/{specialOrder}/pictures/{kind}', [SpecialOrderController::class, 'picture'])
        ->whereNumber('specialOrder')->whereIn('kind', RestorationRequestPictures::KINDS);
    Route::prefix('restorations')->whereNumber('restoration')->group(function (): void {
        Route::get('', [RestorationController::class, 'index']);
        Route::post('', [RestorationController::class, 'store'])->middleware('throttle:restorations');
        Route::get('{restoration}', [RestorationController::class, 'show']);
        Route::post('{restoration}/corners', [RestorationController::class, 'corners'])->middleware('throttle:restorations');
        Route::post('{restoration}/retry', [RestorationController::class, 'retry'])->middleware('throttle:restorations');
        Route::delete('{restoration}', [RestorationController::class, 'destroy']);
        Route::get('{restoration}/pictures/{kind}', [RestorationController::class, 'picture'])->whereIn('kind', ['photo', 'mask', 'proposal']);
    });

    Route::post('restoration-requests', [RestorationRequestController::class, 'store'])->middleware('throttle:restorations');

    Route::post('broadcasting/auth', [CustomerBroadcastAuthController::class, 'authenticate']);
    Route::prefix('support-conversations')->group(function (): void {
        Route::get('linkables', [CustomerSupportConversationController::class, 'linkables']);
        Route::get('', [CustomerSupportConversationController::class, 'index']);
        Route::post('', [CustomerSupportConversationController::class, 'store']);
        Route::get('{conversation}', [CustomerSupportConversationController::class, 'show'])->whereNumber('conversation');
        Route::post('{conversation}/messages', [CustomerSupportConversationController::class, 'storeMessage'])->whereNumber('conversation');
        Route::post('{conversation}/read', [CustomerSupportConversationController::class, 'markRead'])->whereNumber('conversation');
        Route::get('{conversation}/attachments/{attachment}', [CustomerSupportConversationController::class, 'attachment'])->whereNumber(['conversation', 'attachment']);
    });
});
