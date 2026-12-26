<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\SendsRestorations;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/** #415: only the admin and the customer who sent a restoration request see its pictures. */
class RestorationRequestPicturesTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    private FakeMosaicEngine $engine;

    private User $owner;

    /** @var array<string, mixed> */
    private array $request;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Storage::fake('public');
        config(['queue.default' => 'database']);
        $this->engine = new FakeMosaicEngine;
        $this->owner = $this->signedInCustomer();
        $this->request = $this->post('/api/customers/restoration-requests', ['restoration_id' => $this->inState('ready')], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.special_order');
    }

    public function test_the_admin_gets_the_three_pictures_at_addresses_of_the_admins_own(): void
    {
        $this->signInPortal($this->createAdmin());
        $id = $this->request['id'];

        $pictures = $this->getJson("/api/admin/special-requests/{$id}")->assertOk()
            ->assertJsonPath('data.request.restoration.has_proposal', true)
            ->assertJsonPath('data.request.photo_url', null)
            ->json('data.request.restoration.pictures');

        $this->assertSame([
            ['kind' => 'original', 'url' => "/api/admin/special-requests/{$id}/pictures/original"],
            ['kind' => 'marked', 'url' => "/api/admin/special-requests/{$id}/pictures/marked"],
            ['kind' => 'proposal', 'url' => "/api/admin/special-requests/{$id}/pictures/proposal"],
        ], $pictures);
        foreach ($pictures as $picture) {
            $this->get($picture['url'])->assertOk()->assertHeader('Content-Type', 'image/jpeg')
                ->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Content-Type-Options', 'nosniff');
        }
        $this->assertSame('yellow yellow / yellow yellow', $this->seenIn($this->picture($pictures[2]['url'])));
    }

    public function test_the_owner_alone_opens_the_customers_addresses(): void
    {
        $address = "/api/customers/special-orders/{$this->request['id']}/pictures/original";
        $this->get($address)->assertOk()->assertHeader('Content-Type', 'image/jpeg')
            ->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Content-Type-Options', 'nosniff');

        $this->signedInCustomer('stranger@example.com');
        $this->getJson($address)->assertNotFound();
        $this->getJson("/api/customers/special-orders/{$this->request['id']}")->assertNotFound();
    }

    public function test_no_other_person_opens_any_of_the_addresses(): void
    {
        $forCustomer = "/api/customers/special-orders/{$this->request['id']}/pictures/original";
        $forAdmin = "/api/admin/special-requests/{$this->request['id']}/pictures/original";
        $this->getJson($forAdmin)->assertUnauthorized();

        [$branchManager] = $this->createStoreManagerWithStore();
        $onlineManager = User::factory()->create(['type' => 'online-manager', 'status' => 'active', 'password' => 'password123']);
        Store::query()->updateOrCreate(['system_key' => 'online-store'], [
            'name' => 'Online', 'location' => 'Online', 'phone' => '0999000262', 'status' => 'active',
            'store_manager_id' => StoreManager::query()->create(['user_id' => $onlineManager->id, 'status' => 'active'])->id,
        ]);
        foreach ([$branchManager, $onlineManager] as $manager) {
            $this->signInPortal($manager);
            $this->getJson($forAdmin)->assertForbidden();
            $this->getJson($forCustomer)->assertUnauthorized();
        }

        $this->signInPortal($this->createAdmin());
        $this->getJson($forCustomer)->assertUnauthorized();

        $this->unencryptedCookies = [];
        auth()->forgetGuards();
        $this->getJson($forAdmin)->assertUnauthorized();
        $this->getJson($forCustomer)->assertUnauthorized();
    }

    #[TestWith(['mask'])]
    #[TestWith(['original.jpg'])]
    #[TestWith(['..%2F..%2F..%2F.env'])]
    public function test_only_the_three_kinds_have_an_address(string $kind): void
    {
        $this->signInPortal($this->createAdmin());

        $this->getJson("/api/customers/special-orders/{$this->request['id']}/pictures/{$kind}")->assertNotFound();
        $this->getJson("/api/admin/special-requests/{$this->request['id']}/pictures/{$kind}")->assertNotFound();
    }

    /** The disk lost the file, or the request has no pictures of its own. */
    public function test_a_picture_that_is_not_there_is_not_found(): void
    {
        $plain = $this->postJson('/api/customers/special-orders', [
            'type' => 'custom', 'budget' => 320, 'lines' => [['quantity' => 1, 'description' => 'Inlaid box']],
        ])->assertCreated()->assertJsonPath('data.special_order.restoration', null)->json('data.special_order.id');
        Storage::disk('local')->deleteDirectory('restoration-requests');
        // The answer of a restoration's own picture (RestorationPrivacyTest).
        $notFound = fn (string $address) => $this->getJson($address, ['Accept-Language' => 'en'])->assertNotFound()
            ->assertExactJson(['error_code' => 'not_found', 'message' => 'We could not find this picture.']);

        $notFound("/api/customers/special-orders/{$this->request['id']}/pictures/original");
        $this->signInPortal($this->createAdmin());
        $notFound("/api/admin/special-requests/{$plain}/pictures/original");
        $notFound("/api/admin/special-requests/{$this->request['id']}/pictures/original");
    }

    /** The photo of an ordinary custom order is on the public disk; nothing of a restoration ever is. */
    public function test_no_picture_of_a_restoration_is_public(): void
    {
        $this->assertSame([], Storage::disk('public')->allFiles());
        $files = Storage::disk('local')->allFiles('restoration-requests');
        $this->assertCount(3, $files);
        foreach ($files as $file) {
            $this->assertContains($this->get('/storage/'.$file)->getStatusCode(), [403, 404]);
            // The folder's name stays on the server.
            $this->assertStringNotContainsString(basename(dirname($file)), json_encode($this->request));
        }
    }
}
