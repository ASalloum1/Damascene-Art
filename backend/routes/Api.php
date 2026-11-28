<?php

use App\Http\Controllers\Auth\CustomerRegisterController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Auth\PortalSessionController;
use App\Http\Controllers\ChatbotController;
use App\Http\Controllers\SceneController;
use App\Http\Middleware\BootstrapPortalSession;
use App\Http\Middleware\CustomerRegistrationGate;
use App\Http\Middleware\PortalCsrf;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Facades\Route;

Route::post('login', [LoginController::class, 'store']);
Route::post('customers/register', [CustomerRegisterController::class, 'store'])
    ->middleware(CustomerRegistrationGate::class);

foreach (['customers' => 'customer', 'staff' => 'staff'] as $path => $scope) {
    Route::prefix($path)->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, BootstrapPortalSession::class.':'.$scope])->group(function () use ($scope): void {
        Route::post('login', [PortalSessionController::class, 'login'])->middleware([PortalCsrf::class.':'.$scope, 'throttle:portal-login']);
        Route::get('me', [PortalSessionController::class, 'me']);
        Route::post('logout', [PortalSessionController::class, 'logout'])->middleware(PortalCsrf::class.':'.$scope);
    });
}

Route::prefix('staff/scene')->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, 'portal-protected:staff', 'auth:sanctum', 'reject-scan-token', 'portal-csrf:staff', 'actor:staff'])->group(function (): void {
    Route::get('themes', [SceneController::class, 'themes'])->middleware('throttle:30,1');
    Route::post('marketing', [SceneController::class, 'storeMarketingDraft'])->middleware('throttle:scene-customer-edit');
    Route::post('marketing/{draft}/save', [SceneController::class, 'saveMarketingDraft'])->whereUuid('draft');
});

// Shared API routes go here.

// Customer chat widget: open to guests (the widget sends no token).
// The chatbot service has no rate limit of its own (INTEGRATION.md section 7).
Route::post('chat', [ChatbotController::class, 'send'])->middleware('throttle:10,1');
Route::get('chat/health', [ChatbotController::class, 'health'])->middleware('throttle:30,1');

// Scene generation (ai-services/scene-generation). The themes list serves the
// customer editor and both Marketing scene pages, so any signed-in actor may
// read it. The customer editor is behind login in the storefront
// (AUTH_REQUIRED_PAGES), so its routes are for customers only.
// The store-manager and admin marketing routes are not built yet.
Route::prefix('scene')->middleware(['auth:sanctum', 'reject-scan-token'])->group(function (): void {
    Route::get('themes', [SceneController::class, 'themes'])->middleware('throttle:30,1');

    Route::middleware('actor:customers')->group(function (): void {
        // Each call is a paid image generation: limits in AppServiceProvider.
        Route::post('customer-edit', [SceneController::class, 'storeCustomerEdit'])
            ->middleware('throttle:scene-customer-edit');
        Route::post('customer-edit/{sceneEdit}/used-in-order', [SceneController::class, 'markUsedInOrder'])
            ->whereNumber('sceneEdit')
            ->middleware('throttle:30,1');
    });

    Route::post('marketing', [SceneController::class, 'storeMarketingDraft'])
        ->middleware('throttle:scene-customer-edit');
    Route::post('marketing/{draft}/save', [SceneController::class, 'saveMarketingDraft'])->whereUuid('draft');
});

Route::get('scene/marketing-drafts/{draft}/preview', [SceneController::class, 'previewMarketingDraft'])
    ->whereUuid('draft')
    ->middleware('signed')
    ->name('scene.marketing-draft.preview');
Route::get('scene/marketing-requests/{productRequest}/preview', [SceneController::class, 'previewProductRequestScene'])
    ->whereNumber('productRequest')
    ->middleware('signed')
    ->name('scene.marketing-request.preview');

Route::prefix('admin')->group(__DIR__.'/Admin.php');
Route::prefix('customers')->group(__DIR__.'/Customers.php');
Route::prefix('store-manager')->group(__DIR__.'/StoreManager.php');
Route::prefix('online-manager')->group(__DIR__.'/OnlineManager.php');
