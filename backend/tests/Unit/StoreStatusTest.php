<?php

namespace Tests\Unit;

use App\Models\Store;
use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StoreStatusTest extends TestCase
{
    use RefreshDatabase;

    public function test_active_scope_agrees_with_presenter_for_legacy_and_unknown_statuses(): void
    {
        $statuses = [
            'active', 'open', ' Open ', 'نشط', null, '', " \t\r\n", "\tACTIVE\n", "\u{00a0}نشط\u{00a0}",
            'disabled', 'closed', 'معطل', 'معطّل', 'unknown', 'enabled', 'op en', 'ac-tive', "\u{00a0}",
        ];
        $stores = collect($statuses)->map(fn (?string $status, int $i) => Store::create([
            'name' => 'Branch '.$i,
            'status' => $status,
        ]));
        $expected = $stores->filter(fn (Store $store) => ApiPresenter::normalizeStoreStatus($store->status) === 'active');

        $this->assertEqualsCanonicalizing(
            $expected->pluck('id')->all(),
            Store::query()->whereKey($stores->pluck('id'))->active()->pluck('id')->all(),
        );
    }
}
