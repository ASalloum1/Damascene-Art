<?php

namespace Tests\Feature\System;

use App\Models\StoreStockBalance;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DailyLogIntakeSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_link_at_damascus_midnight_keeps_the_receiving_card_and_original_reviewer_once(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $proposed = $this->createProduct($branch, 'Small box');
        $received = $this->createProduct($branch, 'Large box', amount: 2);
        $admin = $this->createAdmin();

        $this->travelTo(CarbonImmutable::parse('2026-12-15 20:59:59 UTC'));
        $request = $this->signInPortal($manager)->postJson('/api/store-manager/product-requests', [
            'type' => 'addition', 'product_id' => $proposed->id, 'quantity' => 3,
        ])->assertCreated()->json('data.request');

        $this->travelTo(CarbonImmutable::parse('2026-12-15 21:00:00 UTC'));
        $this->signInPortal($admin);
        $review = '/api/admin/product-requests/'.$request['id'].'/review';
        $this->postJson($review, ['decision' => 'link', 'linked_product_id' => $received->id])
            ->assertOk()->assertJsonPath('data.request.status', 'linked');
        $admin->update(['first_name' => 'Renamed']);
        $this->postJson($review, ['decision' => 'approve'])->assertOk()->assertJsonPath('data.request.status', 'linked');

        $balances = StoreStockBalance::pluck('quantity', 'product_id');
        $this->assertSame(5, $balances[$received->id]);
        $this->getJson('/api/admin/daily-log?date=2026-12-15')->assertOk()->assertJsonPath('data.movements', []);
        $movement = $this->getJson('/api/admin/daily-log')->assertOk()
            ->assertJsonPath('data.date', '2026-12-16')
            ->assertJsonPath('data.entries', [])
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'stock_intake')
            ->assertJsonPath('data.movements.0.reference', $request['number'])
            ->assertJsonPath('data.movements.0.occurred_at', '2026-12-15T21:00:00+00:00')
            ->assertJsonPath('data.movements.0.direction', 'in')
            ->assertJsonPath('data.movements.0.quantity_delta', 3)
            ->assertJsonPath('data.movements.0.product_id', $received->id)
            ->assertJsonPath('data.movements.0.product_name', 'Large box')
            ->assertJsonPath('data.movements.0.store_id', $branch->id)
            ->assertJsonPath('data.movements.0.store_name', $branch->name)
            ->assertJsonMissingPath('data.movements.0.counterparty')
            ->assertJsonPath('data.movements.0.actor', 'Admin User')
            ->json('data.movements.0');
        $this->signInPortal($manager)->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonPath('data.movements', [$movement]);
        $this->assertEquals($balances, StoreStockBalance::pluck('quantity', 'product_id'));
    }
}
