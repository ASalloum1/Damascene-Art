<?php

use App\Http\Controllers\Auth\CustomerActivationController;
use App\Http\Controllers\Auth\CustomerEmailChangeController;
use App\Http\Controllers\Auth\CustomerPasswordResetController;
use App\Http\Controllers\Auth\CustomerRegisterController;
use App\Http\Controllers\Auth\GoogleSignInController;
use App\Http\Controllers\Auth\PortalSessionController;
use App\Http\Controllers\Auth\StaffProfilePhotoController;
use App\Http\Controllers\Auth\StaffSessionsController;
use App\Http\Controllers\ChatbotController;
use App\Http\Controllers\customers\VisualSearchController;
use App\Http\Controllers\Messaging\FulfillmentMessageController;
use App\Http\Controllers\Messaging\InternalConversationController;
use App\Http\Controllers\Messaging\StaffBroadcastAuthController;
use App\Http\Controllers\Messaging\StaffSupportConversationController;
use App\Http\Controllers\SceneController;
use App\Http\Controllers\StoreManagers\PhonePairingController;
use App\Http\Controllers\StoreManagers\PhoneScanController;
use App\Http\Middleware\AuthenticatePhoneScanner;
use App\Http\Middleware\BootstrapPortalSession;
use App\Http\Middleware\CustomerRegistrationGate;
use App\Http\Middleware\PortalCsrf;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Facades\Route;

Route::post('customers/register', [CustomerRegisterController::class, 'store'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:customer-register']);
Route::post('customers/activation-link', [CustomerActivationController::class, 'requestLink'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:account-email']);
Route::post('customers/activation', [CustomerActivationController::class, 'activate'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:account-link']);
Route::post('customers/password-reset-link', [CustomerPasswordResetController::class, 'requestLink'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:account-email']);
Route::post('customers/password-reset/check', [CustomerPasswordResetController::class, 'check'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:account-link']);
Route::post('customers/password-reset', [CustomerPasswordResetController::class, 'reset'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:account-link']);
Route::post('customers/email-confirmation', [CustomerEmailChangeController::class, 'confirm'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:account-link']);

// «الدخول عبر Google» (ADR 0057): whether to show the button, the button, then the page that Google
// sends the customer back to. The first is read by every visit to a sign-in page, so it has no limit.
Route::get('customers/sign-in-options', [GoogleSignInController::class, 'options']);
Route::post('customers/google/start', [GoogleSignInController::class, 'start'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:portal-login']);
Route::post('customers/google/verify', [GoogleSignInController::class, 'verify'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:portal-login']);
Route::post('customers/google/login', [GoogleSignInController::class, 'login'])
    ->middleware([CustomerRegistrationGate::class, 'throttle:portal-login']);

foreach (['customers' => 'customer', 'staff' => 'staff'] as $path => $scope) {
    Route::prefix($path)->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, BootstrapPortalSession::class.':'.$scope])->group(function () use ($scope): void {
        Route::post('login', [PortalSessionController::class, 'login'])->middleware([PortalCsrf::class.':'.$scope, 'throttle:portal-login']);
        Route::get('me', [PortalSessionController::class, 'me']);
        Route::post('logout', [PortalSessionController::class, 'logout'])->middleware(PortalCsrf::class.':'.$scope);
    });
}

Route::prefix('staff/scene')->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, 'portal-protected:staff', 'auth:sanctum', 'reject-personal-access-token', 'portal-csrf:staff', 'actor:staff'])->group(function (): void {
    Route::get('themes', [SceneController::class, 'themes'])->middleware('throttle:30,1');
    Route::get('allowance', [SceneController::class, 'staffAllowance']);
    Route::post('marketing', [SceneController::class, 'storeMarketingDraft'])->middleware('throttle:scene-staff');
    Route::post('marketing/{draft}/save', [SceneController::class, 'saveMarketingDraft'])->whereUuid('draft');
});

Route::prefix('staff')->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, 'portal-protected:staff', 'auth:sanctum', 'reject-personal-access-token', 'portal-csrf:staff', 'actor:staff'])->group(function (): void {
    Route::post('broadcasting/auth', [StaffBroadcastAuthController::class, 'authenticate']);
    Route::post('profile/photo', [StaffProfilePhotoController::class, 'store'])->middleware('throttle:20,1');
    Route::delete('profile/photo', [StaffProfilePhotoController::class, 'destroy'])->middleware('throttle:20,1');
    Route::get('sessions', [StaffSessionsController::class, 'index']);
    Route::delete('sessions/others', [StaffSessionsController::class, 'endOthers']);

    Route::prefix('internal-conversations')->group(function (): void {
        Route::get('contacts', [InternalConversationController::class, 'contacts']);
        Route::get('', [InternalConversationController::class, 'index']);
        Route::post('', [InternalConversationController::class, 'store']);
        Route::get('{conversation}', [InternalConversationController::class, 'show'])->whereNumber('conversation');
        Route::post('{conversation}/messages', [InternalConversationController::class, 'storeMessage'])->whereNumber('conversation');
        Route::post('{conversation}/read', [InternalConversationController::class, 'markRead'])->whereNumber('conversation');
        Route::get('{conversation}/attachments/{attachment}', [InternalConversationController::class, 'attachment'])->whereNumber(['conversation', 'attachment']);
    });

    Route::prefix('support-conversations')->group(function (): void {
        Route::get('customers', [StaffSupportConversationController::class, 'customers']);
        Route::get('', [StaffSupportConversationController::class, 'index']);
        Route::post('', [StaffSupportConversationController::class, 'store']);
        Route::get('{conversation}', [StaffSupportConversationController::class, 'show'])->whereNumber('conversation');
        Route::post('{conversation}/messages', [StaffSupportConversationController::class, 'storeMessage'])->whereNumber('conversation');
        Route::post('{conversation}/claim', [StaffSupportConversationController::class, 'claim'])->whereNumber('conversation');
        Route::post('{conversation}/release', [StaffSupportConversationController::class, 'release'])->whereNumber('conversation');
        Route::post('{conversation}/status', [StaffSupportConversationController::class, 'updateStatus'])->whereNumber('conversation');
        Route::post('{conversation}/read', [StaffSupportConversationController::class, 'markRead'])->whereNumber('conversation');
        Route::get('{conversation}/attachments/{attachment}', [StaffSupportConversationController::class, 'attachment'])->whereNumber(['conversation', 'attachment']);
    });

    Route::prefix('fulfillment-messages')->group(function (): void {
        Route::get('', [FulfillmentMessageController::class, 'index']);
        Route::post('{allocation}/messages', [FulfillmentMessageController::class, 'storeMessage'])->whereNumber('allocation');
    });
});

// Shared API routes go here.
Route::post('pos/phone-pairings', [PhonePairingController::class, 'redeem'])->middleware('throttle:30,1');
Route::middleware(AuthenticatePhoneScanner::class)->group(function (): void {
    Route::get('pos/phone', [PhonePairingController::class, 'phone']);
    Route::post('pos/phone/heartbeat', [PhonePairingController::class, 'heartbeat']);
    Route::delete('pos/phone', [PhonePairingController::class, 'end']);
    Route::put('pos/phone/coupon', [PhoneScanController::class, 'coupon'])->middleware('throttle:30,1');
    Route::post('pos/phone/scans', [PhoneScanController::class, 'store']);
    Route::get('pos/phone/scans/{requestId}', [PhoneScanController::class, 'show'])->whereUuid('requestId');
});

// Customer chat widget: open to guests (the widget sends no token).
// The chatbot service has no rate limit of its own (INTEGRATION.md section 7).
// The 'chat' limiter (AppServiceProvider) allows 10 messages a minute per IP.
Route::post('chat', [ChatbotController::class, 'send'])->middleware('throttle:chat');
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
