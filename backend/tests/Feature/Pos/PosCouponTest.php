<?php

namespace Tests\Feature\Pos;

use App\Models\Coupon;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class PosCouponTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const DRAFT = '/api/store-manager/pos/draft/';

    private function openInvoice(): array
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        StoreStockBalance::query()->create(['store_id' => $store->id, 'product_id' => $product->id, 'quantity' => 3]);
        $this->signInPortal($manager);
        $tab = ['tab_id' => (string) Str::uuid()];
        $this->postJson(self::DRAFT.'lease', $tab + ['realtime_ready' => true])->assertOk();
        $this->putJson(self::DRAFT.'line', $tab + ['revision' => 0, 'product_id' => $product->id, 'quantity' => 2])->assertOk();

        return $tab;
    }

    private function coupon(): Coupon
    {
        return Coupon::create(['name' => 'Public offer', 'code' => 'PUBLIC20', 'type' => 'percentage', 'value' => 20, 'is_active' => true]);
    }

    public function test_apply_remove_and_reject_without_spending_a_use(): void
    {
        $tab = $this->openInvoice();
        $coupon = $this->coupon();
        $path = self::DRAFT.'coupon';
        $apply = $tab + ['revision' => 1, 'coupon_code' => 'public20'];
        $this->putJson($path, ['tab_id' => (string) Str::uuid()] + $apply)->assertConflict();
        $this->putJson($path, ['coupon_code' => 'UNKNOWN'] + $apply)->assertUnprocessable();
        $this->putJson($path, $apply)->assertOk()->assertJsonPath('coupon.code', 'PUBLIC20')->assertJsonPath('revision', 2);
        $this->putJson($path, $apply)->assertConflict();
        $this->postJson(self::DRAFT.'lease', $tab)->assertJsonPath('coupon.value', 20);
        $this->putJson($path, $tab + ['revision' => 2, 'coupon_code' => null])->assertOk()->assertJsonPath('revision', 3);
        $this->postJson(self::DRAFT.'lease', $tab)->assertJsonPath('coupon', null);
        $this->assertSame(0, $coupon->refresh()->pos_usage_count);
    }

    public function test_sale_snapshots_the_discount_once_and_rejects_a_changed_retry(): void
    {
        $tab = $this->openInvoice();
        $coupon = $this->coupon();
        $this->postJson(self::DRAFT.'review', $tab + ['revision' => 1])->assertOk();
        $payload = $tab + ['confirmation_key' => (string) Str::uuid(), 'prices' => [], 'revision' => 1, 'coupon_code' => 'PUBLIC20'];
        $this->postJson(self::DRAFT.'sale', $payload)->assertCreated()->assertJsonPath('sale.coupon_code', 'PUBLIC20')
            ->assertJsonPath('sale.subtotal', 240)->assertJsonPath('sale.coupon_discount', 48)->assertJsonPath('sale.total', 192);
        $coupon->update(['is_active' => false]);
        $this->postJson(self::DRAFT.'sale', $payload)->assertCreated()->assertJsonPath('sale.total', 192);
        $this->postJson(self::DRAFT.'sale', ['coupon_code' => 'OTHER'] + $payload)->assertConflict();
        $this->assertDatabaseCount('in_store_sales', 1);
        $this->assertDatabaseHas('in_store_sales', ['coupon_id' => $coupon->id, 'coupon_code' => 'PUBLIC20', 'coupon_discount' => 48]);
        $this->assertDatabaseCount('treasury_movements', 1);
        $this->assertDatabaseHas('treasury_movements', ['signed_amount' => 192]);
        $this->assertSame(1, $coupon->refresh()->pos_usage_count);
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 1]);
    }

    public function test_invalid_or_changed_terms_never_charge_the_customer_or_move_stock(): void
    {
        $tab = $this->openInvoice();
        $coupon = $this->coupon();
        $this->putJson(self::DRAFT.'coupon', $tab + ['revision' => 1, 'coupon_code' => $coupon->code])->assertOk();
        $this->postJson(self::DRAFT.'review', $tab + ['revision' => 2])->assertOk();
        $payload = $tab + ['confirmation_key' => (string) Str::uuid(), 'prices' => [], 'revision' => 2, 'coupon_code' => $coupon->code];
        foreach ([
            ['is_active' => false], ['value' => 15], ['pos_starts_at' => now()->addDay()],
            ['pos_ends_at' => now()->subMinute()], ['pos_usage_limit' => 1, 'pos_usage_count' => 1],
        ] as $invalid) {
            $coupon->forceFill($invalid)->save();
            $this->postJson(self::DRAFT.'sale', $payload)->assertUnprocessable();
            $coupon->forceFill(['is_active' => true, 'value' => 20, 'pos_starts_at' => null, 'pos_ends_at' => null, 'pos_usage_limit' => null, 'pos_usage_count' => 0])->save();
        }
        $this->postJson(self::DRAFT.'sale', ['final_total' => 1] + $payload)->assertUnprocessable();
        $this->postJson(self::DRAFT.'sale', ['prices' => [['product_id' => 1, 'unit_price' => 1]]] + $payload)->assertUnprocessable();
        $this->postJson(self::DRAFT.'sale', ['coupon_code' => null] + $payload)->assertConflict();
        $this->assertDatabaseCount('treasury_movements', 0);
        $this->assertDatabaseCount('in_store_sales', 0);
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 3]);
        $this->assertSame(0, $coupon->refresh()->pos_usage_count);
    }

    public function test_fixed_discount_is_capped_and_last_use_is_shared_across_sales(): void
    {
        $tab = $this->openInvoice();
        $coupon = $this->coupon();
        $coupon->forceFill(['type' => 'fixed', 'value' => 300, 'pos_usage_limit' => 1])->save();
        $this->postJson(self::DRAFT.'review', $tab + ['revision' => 1])->assertOk();
        $this->postJson(self::DRAFT.'sale', $tab + ['revision' => 1, 'confirmation_key' => (string) Str::uuid(), 'prices' => [], 'coupon_code' => $coupon->code])
            ->assertCreated()->assertJsonPath('sale.total', 0)->assertJsonPath('sale.coupon_discount', 240);
        $this->postJson(self::DRAFT.'edit', $tab + ['revision' => 1])->assertOk();
        $this->putJson(self::DRAFT.'coupon', $tab + ['revision' => 2, 'coupon_code' => $coupon->code])->assertUnprocessable();
    }

    public function test_phone_changes_only_the_ready_draft_and_never_receives_financial_data(): void
    {
        $tab = $this->openInvoice();
        $coupon = $this->coupon();
        $code = $this->postJson('/api/store-manager/pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Scanner'])->assertCreated()->json('token');
        $path = '/api/pos/phone/coupon';
        $payload = ['revision' => 1, 'generation' => 1, 'coupon_code' => $coupon->code];
        $this->putJson($path, $payload)->assertUnauthorized();
        $this->withToken($token)->putJson($path, ['generation' => 2] + $payload)->assertConflict();
        $this->withToken($token)->putJson($path, $payload)->assertOk()->assertExactJson(['revision' => 2, 'coupon_code' => 'PUBLIC20']);
        $this->withToken($token)->putJson($path, $payload)->assertConflict();
        $this->withToken($token)->postJson('/api/pos/phone/heartbeat')->assertJsonPath('coupon_code', 'PUBLIC20')->assertJsonMissingPath('coupon');
        DB::table('pos_drafts')->where('tab_id', $tab['tab_id'])->update(['state' => 'review']);
        $this->withToken($token)->putJson($path, ['revision' => 2, 'generation' => 1, 'coupon_code' => null])->assertConflict();
        $this->assertSame(0, $coupon->refresh()->pos_usage_count);
    }
}
