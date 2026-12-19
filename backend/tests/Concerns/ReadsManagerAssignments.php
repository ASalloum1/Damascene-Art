<?php

namespace Tests\Concerns;

/**
 * #335: reads every place the admin panel shows a manager-to-branch link and checks they agree.
 * Call it while signed in as an admin.
 */
trait ReadsManagerAssignments
{
    /**
     * Creates an account through POST /api/admin/users and returns the saved user.
     *
     * @param  array<string, mixed>  $fields
     * @return array<string, mixed>
     */
    protected function createUserThroughApi(string $email, string $role, array $fields = []): array
    {
        return $this->postJson('/api/admin/users', [
            'first_name' => 'Assigned',
            'last_name' => $role,
            'email' => $email,
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => $role,
            'status' => 'active',
            ...$fields,
        ])->assertCreated()->json('data.user');
    }

    /**
     * Each user's details and list row show the expected store, and each branch's details and list card show
     * the expected manager, so no stale link survives on either page.
     *
     * @param  array<int, int|null>  $userStores  users.id => the store id it shows (null = «بدون متجر»)
     * @param  array<int, int|null>  $branchManagers  branch id => users.id of its manager (null = none)
     */
    protected function assertAssignments(array $userStores, array $branchManagers): void
    {
        $users = collect($this->getJson('/api/admin/users')->assertOk()->json('data.users'))->keyBy('id');
        foreach ($userStores as $userId => $storeId) {
            $details = $this->getJson("/api/admin/users/{$userId}")->assertOk()->json('data.user');
            foreach (['details' => $details, 'list' => $users[$userId] ?? null] as $source => $read) {
                $this->assertNotNull($read, "user {$userId} is missing from the {$source}");
                $this->assertSame($storeId, $read['store']['id'] ?? null, "user {$userId} {$source}: store");
            }
        }

        $stores = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->keyBy('id');
        foreach ($branchManagers as $storeId => $userId) {
            $details = $this->getJson("/api/admin/stores/{$storeId}")->assertOk()->json('data.store');
            foreach (['details' => $details, 'list' => $stores[$storeId] ?? null] as $source => $read) {
                $this->assertNotNull($read, "branch {$storeId} is missing from the {$source}");
                $this->assertSame($userId, $read['manager']['id'] ?? null, "branch {$storeId} {$source}: manager");
            }
        }
    }
}
