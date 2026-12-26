<?php

namespace Tests\Feature\Api;

use App\Http\Requests\StockTransfers\StoreTransferRequest;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ApiFormRequestTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_a_check_that_breaks_is_answered_plainly_and_logged_without_its_values(): void
    {
        $this->signInPortal($this->createAdmin());
        DB::statement('ALTER TABLE products RENAME TO products_away');
        Log::spy();

        $this->postJson('/api/admin/transfers', ['from_store_id' => 1, 'to_store_id' => 1, 'product_id' => 424242, 'quantity' => 1])
            ->assertStatus(500)
            ->assertExactJson(['message' => 'Unable to check the request right now.']);

        Log::shouldHaveReceived('error')->once()->withArgs(fn (string $operation, array $context): bool => $operation === StoreTransferRequest::class
            && $context['exception_class'] === QueryException::class
            && ! str_contains(json_encode($context, JSON_THROW_ON_ERROR), '424242'));
    }
}
