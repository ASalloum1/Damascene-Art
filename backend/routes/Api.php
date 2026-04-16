<?php

use App\Http\Controllers\Auth\CustomerRegisterController;
use App\Http\Controllers\Auth\LoginController;
use Illuminate\Support\Facades\Route;

Route::post('login', [LoginController::class, 'store']);
Route::post('customers/register', [CustomerRegisterController::class, 'store']);

// Shared API routes go here.

Route::prefix('admin')->group(__DIR__.'/Admin.php');
Route::prefix('customers')->group(__DIR__.'/Customers.php');
Route::prefix('store-manager')->group(__DIR__.'/StoreManager.php');
