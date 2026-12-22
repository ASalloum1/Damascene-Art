<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StoreStatusTest extends TestCase
{
    use RefreshDatabase;

    public function test_active_scope_keeps_active_aliases_and_null_and_drops_disabled_and_unknown_statuses(): void
    {
        $in = ['active', 'open', ' Open ', 'نشط', null, '', " \t\r\n", "\tACTIVE\n", "\u{00a0}نشط\u{00a0}"];
        $out = ['disabled', 'closed', 'معطل', 'معطّل', 'unknown', 'enabled', 'op en', 'ac-tive', "\u{00a0}"];
        $stores = collect([...$in, ...$out])->map(fn (?string $status, int $i) => Store::create([
            'name' => 'Branch '.$i,
            'status' => $status,
        ]));
        [$expectedIn, $expectedOut] = [$stores->take(count($in)), $stores->skip(count($in))];
        $active = Store::query()->whereKey($stores->pluck('id'))->active()->pluck('id')->all();

        // Literal expectations: aliases and null in, disabled aliases and unknown values out.
        $this->assertEqualsCanonicalizing($expectedIn->pluck('id')->all(), $active);
        // The scope and the per-row check agree with the presenter on every value.
        foreach ($stores as $store) {
            $presenterActive = ApiPresenter::normalizeStoreStatus($store->status) === 'active';
            $this->assertSame($presenterActive, in_array($store->id, $active, true), var_export($store->status, true));
            $this->assertSame($presenterActive, $store->fresh()->isActive(), var_export($store->status, true));
        }
    }
}
