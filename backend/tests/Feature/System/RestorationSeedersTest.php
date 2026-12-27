<?php

namespace Tests\Feature\System;

use App\Models\Restoration;
use App\Models\User;
use Database\Seeders\E2ERestorationsSeeder;
use Database\Seeders\OwnerPreviewRestorationsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The restorations of the Admin E2E stack and of the owner's preview (#415), as the API shows them. */
class RestorationSeedersTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        $this->seed();
    }

    public function test_the_e2e_stack_gets_restorations_that_nobody_sent_yet(): void
    {
        $before = count($this->requests());

        $this->seed(E2ERestorationsSeeder::class);

        $this->assertCount($before, $this->requests());
        $this->assertDatabaseCount('restorations', 7);
        $this->assertDatabaseCount('jobs', 0);
        // `failed` never has a reason: the queue's worker writes one only for `rejected` (RestorationLine).
        $this->assertEqualsCanonicalizing(['ready', 'failed'], Restoration::query()->distinct()->pluck('status')->map->value->all());
        $this->assertSame([null], Restoration::query()->distinct()->pluck('reason')->all());
    }

    public function test_the_owner_preview_shows_every_state_of_the_pictures(): void
    {
        $this->seed(OwnerPreviewRestorationsSeeder::class);

        $restorations = array_filter($this->requests(), fn (array $request): bool => $request['restoration'] !== null);
        $kinds = array_map(fn (array $request): string => implode(' ', array_column($request['restoration']['pictures'], 'kind')), $restorations);
        $this->assertEqualsCanonicalizing(
            ['original marked proposal', 'original marked proposal', 'original marked proposal', 'original marked proposal', 'original marked proposal', 'original marked', 'original marked', 'original'],
            array_values($kinds),
        );
        $this->assertEqualsCanonicalizing(
            ['new', 'new', 'new', 'new', 'awaiting_customer', 'processing', 'rejected', 'completed'],
            array_column($restorations, 'status'),
        );
        $this->assertContains(null, array_column(array_column($restorations, 'restoration'), 'note'));
    }

    public function test_the_owner_preview_never_reaches_production(): void
    {
        $this->app['env'] = 'production';

        $this->expectException(RuntimeException::class);
        $this->artisan('db:seed', ['--class' => OwnerPreviewRestorationsSeeder::class, '--force' => true])->run();
    }

    /** @return list<array<string, mixed>> the admin's board */
    private function requests(): array
    {
        $this->signInPortal(User::query()->where('type', 'admin')->firstOrFail());

        return $this->getJson('/api/admin/special-requests')->assertOk()->json('data.requests');
    }
}
