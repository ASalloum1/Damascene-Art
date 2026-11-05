<?php

use App\Http\Controllers\Auth\CustomerRegisterController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\ChatbotController;
use Illuminate\Support\Facades\Route;

Route::post('login', [LoginController::class, 'store']);
Route::post('customers/register', [CustomerRegisterController::class, 'store']);

// Shared API routes go here.

// Customer chat widget: open to guests (the widget sends no token).
// The chatbot service has no rate limit of its own (INTEGRATION.md section 7).
Route::post('chat', [ChatbotController::class, 'send'])->middleware('throttle:10,1');
Route::get('chat/health', [ChatbotController::class, 'health'])->middleware('throttle:30,1');

Route::prefix('admin')->group(__DIR__.'/Admin.php');
Route::prefix('customers')->group(__DIR__.'/Customers.php');
Route::prefix('store-manager')->group(__DIR__.'/StoreManager.php');
