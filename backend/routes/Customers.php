<?php

use App\Http\Controllers\customers\AddressController;
use App\Http\Controllers\customers\CartController;
use App\Http\Controllers\customers\CategoryController;
use App\Http\Controllers\customers\ContactUsController;
use App\Http\Controllers\customers\ProductController;
use App\Http\Controllers\customers\ProductCartController;
use App\Http\Controllers\customers\SpecialOrderController;
use App\Http\Controllers\customers\WishListController;
use Illuminate\Support\Facades\Route;

Route::get('categories', [CategoryController::class, 'index']);
Route::get('products', [ProductController::class, 'index']);
Route::post('products/details', [ProductController::class, 'show']);
Route::post('products/by-category', [ProductController::class, 'indexByCategory']);

Route::middleware(['auth:sanctum', 'actor:customers'])->group(function (): void {
    Route::get('carts/in-progres', [CartController::class, 'showInProgress']);
    Route::get('carts/rate-feedbacks', [CartController::class, 'indexRateFeedbacks']);
    Route::post('carts/apply-coupon', [CartController::class, 'applyCoupon']);
    Route::get('addresses', [AddressController::class, 'index']);
    Route::post('addresses', [AddressController::class, 'store']);
    Route::post('addresses/delete', [AddressController::class, 'destroy']);
    Route::get('wish-lists', [WishListController::class, 'index']);
    Route::post('product-carts', [ProductCartController::class, 'store']);
    Route::post('product-carts/delete', [ProductCartController::class, 'destroy']);
    Route::post('product-carts/plus-one', [ProductCartController::class, 'increment']);
    Route::post('product-carts/minus-one', [ProductCartController::class, 'decrement']);
    Route::post('wish-lists', [WishListController::class, 'store']);
    Route::post('contact-us', [ContactUsController::class, 'store']);
    Route::post('special-orders', [SpecialOrderController::class, 'store']);
});
