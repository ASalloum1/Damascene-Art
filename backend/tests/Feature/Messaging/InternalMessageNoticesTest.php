<?php

namespace Tests\Feature\Messaging;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class InternalMessageNoticesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** Nothing is faked here, so TestCase notices when the live notices leave: not before the message is saved. */
    public function test_a_message_is_saved_before_its_live_notices_leave(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();
        $this->signInPortal($admin);
        $this->signInPortal($manager);
        $conversation = $this->postJson('/api/staff/internal-conversations', ['recipient_user_id' => $admin->id])->assertSuccessful()->json('data.conversation.id');

        $this->postJson("/api/staff/internal-conversations/{$conversation}/messages", ['body' => 'Is the box ready?'])->assertSuccessful();

        $this->assertDatabaseCount('conversation_messages', 1);
    }
}
