<?php

use App\Http\Controllers\Auth\CustomerRegisterController;
use App\Http\Controllers\Auth\PortalSessionController;
use App\Http\Controllers\ChatbotController;
use App\Http\Controllers\customers\VisualSearchController;
use App\Http\Controllers\SceneController;
use App\Http\Middleware\BootstrapPortalSession;
use App\Http\Middleware\CustomerRegistrationGate;
use App\Http\Middleware\PortalCsrf;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Facades\Route;

Route::post('customers/register', [CustomerRegisterController::class, 'store'])
    ->middleware(CustomerRegistrationGate::class);

foreach (['customers' => 'customer', 'staff' => 'staff'] as $path => $scope) {
    Route::prefix($path)->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, BootstrapPortalSession::class.':'.$scope])->group(function () use ($scope): void {
        Route::post('login', [PortalSessionController::class, 'login'])->middleware([PortalCsrf::class.':'.$scope, 'throttle:portal-login']);
        Route::get('me', [PortalSessionController::class, 'me']);
        Route::post('logout', [PortalSessionController::class, 'logout'])->middleware(PortalCsrf::class.':'.$scope);
    });
}

Route::prefix('staff/scene')->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, 'portal-protected:staff', 'auth:sanctum', 'reject-personal-access-token', 'portal-csrf:staff', 'actor:staff'])->group(function (): void {
    Route::get('themes', [SceneController::class, 'themes'])->middleware('throttle:30,1');
    Route::post('marketing', [SceneController::class, 'storeMarketingDraft'])->middleware('throttle:scene-customer-edit');
    Route::post('marketing/{draft}/save', [SceneController::class, 'saveMarketingDraft'])->whereUuid('draft');
});

// Shared API routes go here.

// Customer chat widget: open to guests (the widget sends no token).
// The chatbot service has no rate limit of its own (INTEGRATION.md section 7).
Route::post('chat', [ChatbotController::class, 'send'])->middleware('throttle:10,1');
Route::get('chat/health', [ChatbotController::class, 'health'])->middleware('throttle:30,1');

// Customer visual search returns product cards resolved from indexed gallery
// image IDs. It is public like the customer catalog and uses separate limits.
Route::post('visual-search', [VisualSearchController::class, 'search'])->middleware('throttle:30,1');
Route::post('visual-search/click', [VisualSearchController::class, 'logClick'])->middleware('throttle:60,1');

// Scene generation (ai-services/scene-generation). Customer theme and edit
// routes are scoped to the customer cookie session in Customers.php. Staff
// themes and marketing drafts above require the staff cookie session and role.
// The preview routes below are intentionally public through signed URLs.
Route::get('scene/marketing-drafts/{draft}/preview', [SceneController::class, 'previewMarketingDraft'])
    ->whereUuid('draft')
    ->middleware('signed')
    ->name('scene.marketing-draft.preview');
Route::get('scene/marketing-requests/{productRequest}/preview', [SceneController::class, 'previewProductRequestScene'])
    ->whereNumber('productRequest')
    ->middleware('signed')
    ->name('scene.marketing-request.preview');
Route::get('scene/product-requests/{productRequest}/images/{imageKey}/preview', [SceneController::class, 'previewProductRequestImage'])
    ->whereNumber('productRequest')
    ->whereUuid('imageKey')
    ->middleware('signed')
    ->name('scene.product-request-image.preview');

Route::prefix('admin')->group(__DIR__.'/Admin.php');
Route::prefix('customers')->group(__DIR__.'/Customers.php');
Route::prefix('store-manager')->group(__DIR__.'/StoreManager.php');
Route::prefix('online-manager')->group(__DIR__.'/OnlineManager.php');
