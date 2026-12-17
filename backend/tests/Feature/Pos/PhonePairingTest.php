<?php

namespace Tests\Feature\Pos;

use App\Models\StoreStockBalance;
use App\Services\Auth\RevokeUserCredentials;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class PhonePairingTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_pairing_code_can_only_be_redeemed_once(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);

        $issued = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated();
        $code = $issued->json('code');
        $id = $issued->json('id');
        $cookies = $this->unencryptedCookies;
        $headers = $this->defaultHeaders;

        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();

        $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Counter phone'])
            ->assertCreated()->assertJsonStructure(['token']);
        $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Another phone'])
            ->assertUnprocessable();
        $this->unencryptedCookies = $cookies;
        $this->defaultHeaders = $headers;
        auth()->forgetGuards();
        $this->getJson("/api/store-manager/pos/pairing-codes/{$id}")->assertOk()->assertJsonPath('status', 'consumed');
    }

    public function test_expired_pairing_code_cannot_be_redeemed(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');

        $this->travel(121)->seconds();
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Counter phone'])->assertUnprocessable();
    }

    public function test_regenerating_pairing_code_invalidates_the_previous_code(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $old = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $new = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $this->postJson('/api/pos/phone-pairings', ['code' => $old, 'label' => 'Phone'])->assertUnprocessable();
        $this->postJson('/api/pos/phone-pairings', ['code' => $new, 'label' => 'Phone'])->assertCreated();
    }

    public function test_branch_cannot_pair_more_than_five_phones(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        for ($index = 0; $index < 6; $index++) {
            $this->signInPortal($manager);
            $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
            $this->defaultCookies = [];
            $this->unencryptedCookies = [];
            $this->withoutHeader('X-XSRF-TOKEN');
            auth()->forgetGuards();
            $response = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Counter phone']);
            $index < 5 ? $response->assertCreated() : $response->assertUnprocessable();
        }
    }

    public function test_phone_token_is_scan_only_and_can_end_its_pairing(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Counter phone'])->assertCreated()->json('token');
        $this->withToken($token)->getJson('/api/pos/phone')->assertOk()->assertJsonPath('label', 'Counter phone');
        $this->withToken($token)->getJson('/api/store-manager/pos/products')->assertForbidden();
        $this->withToken($token)->deleteJson('/api/pos/phone')->assertNoContent();
        $this->withToken($token)->getJson('/api/pos/phone')->assertUnauthorized();
    }

    public function test_manager_can_rename_and_revoke_a_paired_phone(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Counter phone', 'device_name' => 'Pixel 8'])->assertCreated()->json('token');
        $this->signInPortal($manager);
        $id = $this->getJson('/api/store-manager/pos/phones')->assertOk()->json('devices.0.id');
        $this->patchJson("/api/store-manager/pos/phones/{$id}", ['label' => 'Ahmed'])->assertOk()->assertJsonPath('label', 'Ahmed');
        $this->getJson('/api/store-manager/pos/phones')->assertOk()->assertJsonPath('devices.0.device_name', 'Pixel 8');
        $this->deleteJson("/api/store-manager/pos/phones/{$id}")->assertNoContent();
        // #243: revoking deletes the phone's token, and the device row cascades with it.
        $this->getJson('/api/store-manager/pos/phones')->assertOk()->assertJsonCount(0, 'devices');
        $this->assertDatabaseMissing('pos_phone_devices', ['id' => $id]);
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $this->withToken($token)->getJson('/api/pos/phone')->assertUnauthorized();
    }

    public function test_other_personal_tokens_cannot_use_phone_endpoints(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $token = $manager->createToken('unrelated', ['pos:scan'], now()->addDay())->plainTextToken;
        $this->withToken($token)->getJson('/api/pos/phone')->assertUnauthorized();
        $this->withToken($token)->deleteJson('/api/pos/phone')->assertUnauthorized();
    }

    public function test_password_change_revokes_phone_token(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token');
        app(RevokeUserCredentials::class)->changePassword($manager, 'new-password123');
        $this->withToken($token)->getJson('/api/pos/phone')->assertUnauthorized();
    }

    public function test_disabled_owner_or_changed_role_cannot_use_phone_token(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token');
        $manager->forceFill(['status' => 'disabled'])->save();
        $this->withToken($token)->getJson('/api/pos/phone')->assertUnauthorized();
        $manager->forceFill(['status' => 'active', 'type' => 'customers'])->save();
        $this->withToken($token)->getJson('/api/pos/phone')->assertUnauthorized();
    }

    public function test_pairing_survives_desktop_logout_but_expires_after_seven_days(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $cookies = $this->unencryptedCookies;
        $headers = $this->defaultHeaders;
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token');
        $this->unencryptedCookies = $cookies;
        $this->defaultHeaders = $headers;
        auth()->forgetGuards();
        $this->postJson('/api/staff/logout')->assertNoContent();
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $this->withToken($token)->getJson('/api/pos/phone')->assertOk()->assertJsonPath('ready', false);
        $this->travel(8)->days();
        $this->withToken($token)->getJson('/api/pos/phone')->assertUnauthorized();
    }

    public function test_scan_is_rejected_when_no_pos_is_ready(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token');
        $this->withToken($token)->postJson('/api/pos/phone/scans', [
            'request_id' => '2e00d9da-7a1a-4c9e-ab29-e35b79d6db33', 'code' => 'QR-DA-001',
        ])->assertStatus(409)->assertJsonPath('readiness', 'away');
    }

    public function test_scanner_receives_only_the_reason_for_an_unavailable_desktop(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $this->postJson('/api/store-manager/pos/draft/lease', [
            'tab_id' => (string) Str::uuid(), 'realtime_ready' => true,
        ])->assertOk();
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token');
        foreach ([
            'review' => ['state' => 'review'],
            'receipt' => ['state' => 'receipt'],
            'offline' => ['state' => 'editing', 'phone_ready' => false],
            'away' => ['state' => 'suspended', 'lease_expires_at' => now()],
            'logged_out' => ['session_id' => 'ended'],
        ] as $reason => $state) {
            DB::table('pos_drafts')->where('store_id', $manager->storeManager->store->id)->update($state);
            $this->withToken($token)->postJson('/api/pos/phone/scans', [
                'request_id' => (string) Str::uuid(), 'code' => 'QR-DA-001',
            ])->assertConflict()->assertExactJson(['message' => 'POS is not ready.', 'readiness' => $reason]);
        }
        $this->assertDatabaseCount('pos_phone_scans', 0);
    }

    public function test_pos_lease_is_exclusive_and_can_be_released(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $other = 'a7112a9d-85f7-469f-94a8-dd453736d090';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk()->assertJsonPath('state', 'editing');
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $other])->assertStatus(409);
        $this->deleteJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertNoContent();
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $other])->assertOk();
    }

    public function test_manager_phone_list_reports_pos_readiness(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $this->getJson('/api/store-manager/pos/phones')->assertOk()->assertJsonPath('pos_ready', false);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab, 'realtime_ready' => true])->assertOk();
        $this->getJson('/api/store-manager/pos/phones')->assertOk()->assertJsonPath('pos_ready', true);
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => $tab, 'revision' => 0])->assertOk();
        $this->getJson('/api/store-manager/pos/phones')->assertOk()->assertJsonPath('pos_ready', false);
    }

    public function test_ready_desktop_acknowledges_a_scan_once_and_phone_receives_no_price(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        $product->update(['qr_enabled' => true]);
        StoreStockBalance::query()->create(['store_id' => $store->id, 'product_id' => $product->id, 'quantity' => 3, 'reserved_quantity' => 0]);
        $this->signInPortal($manager);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab, 'realtime_ready' => true])->assertOk();
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $cookies = $this->unencryptedCookies;
        $headers = $this->defaultHeaders;
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token');
        $requestId = '2e00d9da-7a1a-4c9e-ab29-e35b79d6db33';
        $scanId = $this->withToken($token)->postJson('/api/pos/phone/scans', ['request_id' => $requestId, 'code' => $product->qr_code])->assertAccepted()->json('scan_id');
        $this->withToken($token)->postJson('/api/pos/phone/scans', ['request_id' => $requestId, 'code' => $product->qr_code])->assertAccepted()->assertJsonPath('scan_id', $scanId);
        $this->unencryptedCookies = $cookies;
        $this->defaultHeaders = $headers;
        auth()->forgetGuards();
        $this->postJson("/api/store-manager/pos/draft/scans/{$scanId}/ack", ['tab_id' => $tab])->assertOk()->assertJsonPath('quantity', 1);
        $this->postJson("/api/store-manager/pos/draft/scans/{$scanId}/ack", ['tab_id' => $tab])->assertOk()->assertJsonPath('quantity', 1);
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $this->withToken($token)->getJson("/api/pos/phone/scans/{$requestId}")->assertOk()
            ->assertJsonPath('result.quantity', 1)->assertJsonMissingPath('result.price');
    }

    public function test_desktop_draft_changes_require_current_revision(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        StoreStockBalance::query()->create(['store_id' => $store->id, 'product_id' => $product->id, 'quantity' => 3, 'reserved_quantity' => 0]);
        $this->signInPortal($manager);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk();
        $payload = ['tab_id' => $tab, 'revision' => 0, 'product_id' => $product->id, 'quantity' => 2];
        $this->putJson('/api/store-manager/pos/draft/line', $payload)->assertOk()->assertJsonPath('revision', 1)->assertJsonPath('lines.0.quantity', 2);
        $this->putJson('/api/store-manager/pos/draft/line', $payload)->assertStatus(409);
    }

    public function test_unavailable_draft_lines_can_be_removed_after_takeover(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        StoreStockBalance::query()->create(['store_id' => $store->id, 'product_id' => $product->id, 'quantity' => 3]);
        $this->signInPortal($manager);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $other = 'a7112a9d-85f7-469f-94a8-dd453736d090';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', ['tab_id' => $tab, 'revision' => 0, 'product_id' => $product->id, 'quantity' => 1])->assertOk();
        $product->update(['status' => 'hidden']);
        $this->deleteJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertNoContent();
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $other])->assertOk()->assertJsonPath('lines.0.product_id', $product->id);
        $payload = ['tab_id' => $other, 'revision' => 1, 'product_id' => $product->id, 'quantity' => 0];
        $this->putJson('/api/store-manager/pos/draft/line', [...$payload, 'tab_id' => $tab])->assertStatus(409);
        $this->putJson('/api/store-manager/pos/draft/line', [...$payload, 'revision' => 0])->assertStatus(409);
        $this->putJson('/api/store-manager/pos/draft/line', $payload)->assertOk()->assertJsonPath('lines', [])->assertJsonPath('revision', 2);
        $this->putJson('/api/store-manager/pos/draft/line', [...$payload, 'revision' => 2])->assertNotFound();
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $other])->assertOk()->assertJsonPath('lines', []);
    }

    public function test_missing_draft_product_remains_in_snapshot_and_can_be_removed(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk();
        DB::table('pos_drafts')->where('store_id', $store->id)->update(['lines' => json_encode([['product_id' => 999999, 'quantity' => 1]])]);
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk()
            ->assertJsonPath('lines.0.product_id', 999999)->assertJsonPath('products', []);
        $this->putJson('/api/store-manager/pos/draft/line', ['tab_id' => $tab, 'revision' => 0, 'product_id' => 999999, 'quantity' => 0])
            ->assertOk()->assertJsonPath('lines', []);
    }

    public function test_reconnection_cannot_apply_a_scan_from_an_earlier_generation(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab, 'realtime_ready' => true])->assertOk();
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $cookies = $this->unencryptedCookies;
        $headers = $this->defaultHeaders;
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token');
        $scan = $this->withToken($token)->postJson('/api/pos/phone/scans', ['request_id' => '2e00d9da-7a1a-4c9e-ab29-e35b79d6db33', 'code' => 'QR-DA-001'])->assertAccepted()->json('scan_id');
        $this->unencryptedCookies = $cookies;
        $this->defaultHeaders = $headers;
        auth()->forgetGuards();
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab, 'realtime_ready' => false])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab, 'realtime_ready' => true])->assertOk();
        $this->postJson("/api/store-manager/pos/draft/scans/{$scan}/ack", ['tab_id' => $tab])->assertStatus(409);
    }

    public function test_review_fences_the_editing_lease(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => $tab, 'revision' => 0])->assertOk()->assertJsonPath('state', 'review');
        $this->putJson('/api/store-manager/pos/draft/line', ['tab_id' => $tab, 'revision' => 0, 'product_id' => 1, 'quantity' => 1])->assertStatus(409);
    }

    public function test_sale_uses_the_frozen_draft_quantities(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        StoreStockBalance::query()->create(['store_id' => $store->id, 'product_id' => $product->id, 'quantity' => 3]);
        $this->signInPortal($manager);
        $tab = '14ce5794-26bc-431b-a1f2-c222e22260d7';
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', ['tab_id' => $tab, 'revision' => 0, 'product_id' => $product->id, 'quantity' => 2])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => $tab, 'revision' => 1])->assertOk();
        $payload = ['tab_id' => $tab, 'revision' => 1, 'confirmation_key' => 'e7112a9d-85f7-469f-94a8-dd453736d090', 'prices' => []];
        $this->postJson('/api/store-manager/pos/draft/sale', $payload)->assertCreated()->assertJsonPath('sale.items.0.quantity', 2);
        $this->postJson('/api/store-manager/pos/draft/sale', $payload)->assertCreated()->assertJsonPath('sale.items.0.quantity', 2);
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk()->assertJsonPath('state', 'receipt')->assertJsonPath('sale.items.0.quantity', 2);
        $this->postJson('/api/store-manager/pos/draft/edit', ['tab_id' => $tab, 'revision' => 1])->assertOk()->assertJsonPath('lines', []);
    }
}
