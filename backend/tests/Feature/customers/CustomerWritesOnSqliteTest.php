<?php

namespace Tests\Feature\customers;

use App\Models\Address;
use App\Models\Cart;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\CustomerSceneEdit;
use App\Models\OneTimeLink;
use App\Models\Restoration;
use App\Models\User;
use App\Models\WishList;
use App\Services\Auth\PasswordResetLink;
use Closure;
use Illuminate\Broadcasting\Broadcasters\NullBroadcaster;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Notifications\Events\BroadcastNotificationCreated;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PDO;
use PDOException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\GoogleSignInSteps;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\Concerns\UsesSqliteFile;
use Tests\TestCase;

/**
 * Every customer request that writes, on a real SQLite file, while somebody else writes (ADR 0054).
 */
class CustomerWritesOnSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use GoogleSignInSteps;
    use PlacesOnlineOrders;
    use UsesSqliteFile {
        setUp as private setUpSqliteFile;
    }

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    private const NEW_SUPPORT_MESSAGE = ['support.message.sent', 'support.conversation.updated', BroadcastNotificationCreated::class];

    /** What each request tells the open pages through Reverb. The others tell nothing. */
    private const ANNOUNCES = [
        'POST checkout' => ['fulfillment.status.changed'],
        'POST contact-us' => self::NEW_SUPPORT_MESSAGE,
        'POST restorations/{restoration}/corners' => ['restoration.updated'],
        'POST restorations/{restoration}/retry' => ['restoration.updated'],
        'POST support-conversations' => self::NEW_SUPPORT_MESSAGE,
        'POST support-conversations/{conversation}/messages' => self::NEW_SUPPORT_MESSAGE,
    ];

    /** The other customer routes whose method can write. */
    private const WITHOUT_THE_LOCK = [
        'POST scene/customer-edit', // takes minutes: test_a_scene_being_drawn_does_not_take_the_write_lock
        // These wait for Google and commit their own changes: PortalSqliteConcurrencyTest.
        'POST google/verify',
        'POST profile/photo/google',
        // Opens a large photo and commits its own changes: RestorationOnSqliteTest.
        'POST restorations',
        // Public pages without a session, so without a transaction around the request. They only read.
        'POST products/details',
        'POST products/by-category',
    ];

    protected function setUp(): void
    {
        $this->setUpSqliteFile();
        Storage::fake('public');
        Storage::fake('local');
    }

    /**
     * On 2026-12-23 a customer's new password was refused because the queue worker was writing. A
     * portal request reads its session first, and SQLite refuses the first write after a read at once.
     *
     * @param  Closure(self): array{0?: array<string, mixed>, 1?: int}  $prepare  what the request sends, and the ID in its address
     */
    #[DataProvider('writes')]
    public function test_a_customers_write_waits_out_another_request_that_is_writing(string $route, int $status, Closure $prepare): void
    {
        [$body, $id] = $prepare($this) + [[], null];
        $writer = $this->holdWriteLockFor(100);

        $this->write($route, $body, $id)->assertStatus($status);

        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
    }

    /**
     * BootstrapPortalSession makes a new route take the lock too. Give it a case in writes(). If it only reads
     * or can take long before it commits, name it there and here instead (ADR 0054).
     */
    public function test_every_customer_route_that_can_write_is_decided(): void
    {
        $routes = [];
        foreach (Route::getRoutes() as $route) {
            foreach (array_diff($route->methods(), ['GET', 'HEAD', 'OPTIONS']) as $method) {
                if (str_starts_with($route->uri(), 'api/customers/')) {
                    $routes[] = $method.' '.substr($route->uri(), strlen('api/customers/'));
                }
            }
        }
        $decided = [...array_keys(self::writes()), ...array_keys(self::reads()), ...self::WITHOUT_THE_LOCK];

        $this->assertSame([], array_values(array_diff($routes, $decided)), 'Undecided routes.');
        $this->assertSame([], array_values(array_diff($decided, $routes)), 'Routes that no longer exist.');
    }

    /**
     * Somebody else writes from its start to its end. A passive request does not extend the session.
     *
     * @param  Closure(self): array<string, mixed>  $prepare
     */
    #[DataProvider('reads')]
    public function test_a_request_that_only_reads_needs_no_write_lock(string $route, int $status, Closure $prepare): void
    {
        $body = $prepare($this);
        $other = $this->otherRequest();
        $other->exec('BEGIN IMMEDIATE');

        $this->postJson('/api/customers/'.substr($route, 5), $body, ['X-Portal-Activity' => 'passive'])->assertStatus($status);

        $this->assertSame(0, $other->exec('ROLLBACK'));
    }

    /**
     * Its one write is the session's renewal after the answer, which is repeated as for a page.
     *
     * @param  Closure(self): array<string, mixed>  $prepare
     */
    #[DataProvider('reads')]
    public function test_a_request_that_only_reads_repeats_the_renewal_of_its_session(string $route, int $status, Closure $prepare): void
    {
        $body = $prepare($this);
        $writer = $this->holdWriteLockFor(100);

        $this->write($route, $body)->assertStatus($status);

        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
    }

    /** @return array<string, array{string, int, Closure(self): array<string, mixed>}> */
    public static function reads(): array
    {
        return [
            'POST checkout/quote' => ['POST checkout/quote', 200, function (self $test): array {
                [$user, $cart] = $test->fillCart();
                $test->signInPortal($user);

                return ['shipping_type' => 'standard', 'address_id' => Address::query()->where('customer_id', $cart->customer_id)->value('id')];
            }],
            'POST password-reset/check' => ['POST password-reset/check', 204, function (self $test): array {
                $test->bootstrapCustomerCsrf();
                [$user] = $test->createCustomer();

                return ['token' => (new PasswordResetLink($user->id, Password::createToken($user)))->sealed()];
            }],
            'POST broadcasting/auth' => ['POST broadcasting/auth', 200, function (self $test): array {
                config(['broadcasting.default' => 'reverb', 'broadcasting.connections.reverb.key' => 'key',
                    'broadcasting.connections.reverb.secret' => 'secret', 'broadcasting.connections.reverb.app_id' => 'app']);
                require base_path('routes/channels.php');
                $test->signInPortal($test->createCustomer()[0]);
                $channel = $test->getJson('/api/customers/me')->json('data.user.broadcast_channel_key');

                return ['socket_id' => '1234.5678', 'channel_name' => "private-customer-support-inbox.{$channel}"];
            }],
        ];
    }

    /**
     * Another service can be slow or down. Whatever a request asks or tells it comes after the commit, when
     * others can write.
     *
     * @param  Closure(self): array{0?: array<string, mixed>, 1?: int}  $prepare
     */
    #[DataProvider('writes')]
    public function test_nobody_waits_for_another_service_before_the_commit(string $route, int $status, Closure $prepare): void
    {
        // Somebody has to be listening, and a review is analysed only with a key.
        $this->signInPortal($this->createAdmin());
        config(['services.typesafe.api_key' => 'test-key']);
        [$body, $id] = $prepare($this) + [[], null];
        $network = new class($this->otherRequest()) extends NullBroadcaster
        {
            /** @var list<string> */
            public array $heard = [];

            public function __construct(private readonly PDO $other) {}

            public function broadcast(array $channels, $event, array $payload = []): void
            {
                $this->hear($event);
            }

            public function hear(string $what): void
            {
                try {
                    $this->other->exec('BEGIN IMMEDIATE');
                    $this->other->exec('ROLLBACK');
                    $this->heard[] = $what;
                } catch (PDOException) {
                    $this->heard[] = $what.' while nobody else could write';
                }
            }
        };
        Broadcast::extend('listening', fn () => $network);
        config(['broadcasting.default' => 'listening', 'broadcasting.connections.listening' => ['driver' => 'listening']]);
        Http::fake(function (HttpRequest $request) use ($network) {
            $network->hear($request->url());

            return Http::response();
        });

        $this->write($route, $body, $id)->assertStatus($status);

        $this->assertSame(self::ANNOUNCES[$route] ?? [], $network->heard);
    }

    /** Signing out is one route for both scopes. Staff actions other than signing in stay as they are (ADR 0054). */
    #[TestWith(['customers', 'update'])]
    #[TestWith(['staff', 'select'])]
    public function test_only_the_customers_sign_out_takes_the_lock_before_it_reads(string $scope, string $first): void
    {
        $this->signInPortal($scope === 'staff' ? $this->createAdmin() : $this->createCustomer()[0]);
        $statements = [];
        DB::listen(function (QueryExecuted $query) use (&$statements): void {
            $statements[] = $query->sql;
        });

        $this->postJson("/api/{$scope}/logout")->assertNoContent();

        $this->assertStringStartsWith($first, $statements[0]);
    }

    /**
     * The scene service can take minutes, so its request asks for the lock only when it has the picture. Others
     * can begin to write meanwhile, but not commit: it still keeps its read lock (ADR 0054, "Not covered").
     */
    public function test_a_scene_being_drawn_does_not_take_the_write_lock(): void
    {
        config(['services.scene.url' => 'http://scene.internal', 'services.scene.api_key' => 'test-key']);
        $other = $this->otherRequest();
        Http::fake(['scene.internal/customer-edit' => function () use ($other) {
            $other->exec('BEGIN IMMEDIATE');
            $other->exec('ROLLBACK');

            return Http::response(['image_base64' => self::PNG_BASE64, 'model' => 'test-model']);
        }]);
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        $this->postJson('/api/customers/scene/customer-edit', ['image' => self::photo(), 'prompt' => 'In a courtyard', 'source_type' => 'upload'])->assertOk();

        Http::assertSentCount(1);
        $this->assertDatabaseCount('customer_scene_edits', 1);
    }

    /** @return array<string, array{string, int, Closure(self): array{0?: array<string, mixed>, 1?: int}}> */
    public static function writes(): array
    {
        $password = ['password' => 'new-password', 'password_confirmation' => 'new-password'];
        $visitor = fn (Closure $request): Closure => function (self $test) use ($request): array {
            $test->bootstrapCustomerCsrf();

            return $request($test->createCustomer()[0]);
        };
        $customer = fn (Closure $request): Closure => function (self $test) use ($request): array {
            [$user, $customer] = $test->createCustomer();
            $test->signInPortal($user);

            return $request($customer, $user, $test);
        };
        $address = ['country' => 'SY', 'street' => 'Straight Street', 'city' => 'Damascus', 'zip_code' => '12345'];
        $savedAddress = fn (Customer $customer): int => Address::query()->create(['customer_id' => $customer->id, ...$address])->id;
        $cart = fn (Closure $request): Closure => function (self $test) use ($request): array {
            [$user, $cart] = $test->fillCart(coupon: true);
            $test->signInPortal($user);

            return $request($cart, $test);
        };
        $receivedOrder = fn (Closure $request): Closure => function (self $test) use ($request): array {
            $order = $test->placeOrder();
            $order->update(['status' => 'completed']);

            return $request($order);
        };
        $restoration = fn (string $status, array $body = []): Closure => $customer(fn (Customer $customer): array => [$body, Restoration::query()->create([
            'customer_id' => $customer->id, 'status' => $status, 'engine_job_id' => $status === 'processing' ? 'job-1' : null,
            'folder' => Str::uuid(), 'width' => 400, 'height' => 300, 'queued_at' => now(),
        ])->id]);
        $conversation = fn (self $test): int => $test->postJson('/api/customers/support-conversations', ['subject' => 'Delivery', 'body' => 'When?'])
            ->assertCreated()->json('data.conversation.id');

        $writes = [
            'POST register' => [202, $visitor(fn (): array => [['first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999555555', 'email' => 'rama@example.com', ...$password]])],
            'POST activation-link' => [202, $visitor(fn (User $user): array => [['email' => $user->email]])],
            'POST activation' => [200, $visitor(function (User $user): array {
                $user->forceFill(['activated_at' => null])->save();

                return [['token' => OneTimeLink::issue($user, OneTimeLink::ACTIVATION, $user->email)]];
            })],
            'POST password-reset-link' => [202, $visitor(fn (User $user): array => [['email' => $user->email]])],
            'POST password-reset' => [200, $visitor(fn (User $user): array => [['token' => (new PasswordResetLink($user->id, Password::createToken($user)))->sealed(), ...$password]])],
            'POST email-confirmation' => [200, $visitor(fn (User $user): array => [['token' => OneTimeLink::issue($user, OneTimeLink::EMAIL_CHANGE, 'other@example.com')]])],
            'POST login' => [200, $visitor(fn (User $user): array => [['email' => $user->email, 'password' => 'password123']])],
            'POST google/start' => [200, function (self $test): array {
                $test->setUpGoogle();

                return [];
            }],
            'POST google/login' => [200, function (self $test): array {
                $test->setUpGoogle();
                $answer = $test->chooseGoogleAccount($test->startGoogle());
                $test->postJson('/api/customers/google/verify', $answer)->assertOk();

                return [['state' => $answer['state']]];
            }],
            'POST logout' => [204, $customer(fn (): array => [])],

            'PUT profile' => [200, $customer(fn (): array => [['first_name' => 'Rana', 'email' => 'other@example.com']])],
            'DELETE profile/pending-email' => [200, $customer(function (Customer $customer, User $user): array {
                OneTimeLink::issue($user, OneTimeLink::EMAIL_CHANGE, 'other@example.com');

                return [];
            })],
            'PUT profile/password' => [200, $customer(fn (): array => [['current_password' => 'password123', ...$password]])],
            'POST profile/password-link' => [202, $customer(fn (): array => [[]])],
            'POST profile/photo' => [200, $customer(fn (): array => [['photo' => self::photo()]])],
            'DELETE profile/photo' => [200, $customer(function (Customer $customer, User $user): array {
                $user->forceFill(['profile_photo_path' => 'profile-photos/me.png'])->save();

                return [];
            })],

            'POST addresses' => [201, $customer(fn (): array => [$address])],
            'PUT addresses/{address}' => [200, $customer(fn (Customer $customer): array => [['city' => 'Aleppo'] + $address, $savedAddress($customer)])],
            'POST addresses/delete' => [200, $customer(fn (Customer $customer): array => [['address_id' => $savedAddress($customer)]])],

            'POST product-carts' => [201, $cart(fn (Cart $cart): array => [['product_id' => $cart->productCarts->first()->product_id, 'count' => 1]])],
            'POST product-carts/plus-one' => [200, $cart(fn (Cart $cart): array => [['product_cart_id' => $cart->productCarts->first()->id]])],
            'POST product-carts/minus-one' => [200, $cart(fn (Cart $cart): array => [['product_cart_id' => $cart->productCarts->first()->id]])],
            'POST product-carts/delete' => [200, $cart(fn (Cart $cart): array => [['product_cart_id' => $cart->productCarts->first()->id]])],
            'POST carts/apply-coupon' => [200, $cart(function (Cart $cart): array {
                $cart->update(['coupon_name' => null]);

                return [['code' => Coupon::query()->sole()->code]];
            })],
            'POST carts/remove-coupon' => [200, $cart(fn (): array => [])],
            'POST checkout' => [201, $cart(fn (Cart $cart, self $test): array => [$test->checkoutDetails($cart)])],

            'POST wish-lists' => [201, $customer(fn (Customer $customer, User $user, self $test): array => [
                ['product_id' => $test->createProduct($test->createStoreManagerWithStore()[2])->id],
            ])],
            'DELETE wish-lists/{wishList}' => [200, $customer(fn (Customer $customer, User $user, self $test): array => [[], WishList::query()->create([
                'customer_id' => $customer->id, 'products_id' => $test->createProduct($test->createStoreManagerWithStore()[2])->id,
            ])->id])],

            'POST orders/{cart}/invoice' => [202, $receivedOrder(fn (Cart $order): array => [[], $order->id])],
            'POST orders/{cart}/return-requests' => [201, $receivedOrder(fn (Cart $order): array => [['items' => [
                ['product_cart_id' => $order->productCarts->first()->id, 'unit_ordinal' => 1, 'reason' => 'arrival_damage'],
            ]], $order->id])],
            'POST products/{product}/reviews' => [201, $receivedOrder(fn (Cart $order): array => [['rating' => 5, 'text' => 'Beautiful.'], $order->productCarts->first()->product_id])],
            'POST store-feedback' => [201, $receivedOrder(fn (Cart $order): array => [['order_id' => $order->id, 'rating' => 5, 'text' => 'Careful.']])],

            'POST special-orders' => [201, $customer(fn (): array => [[
                'type' => 'custom', 'lines' => [['quantity' => 1, 'description' => 'An inlaid box']], 'budget' => 450, 'photo' => self::photo(),
            ]])],
            'POST restorations/{restoration}/corners' => [202, $restoration('needs_corners', ['corners' => [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]]])],
            'POST restorations/{restoration}/retry' => [202, $restoration('failed')],
            'DELETE restorations/{restoration}' => [200, $restoration('processing')],
            // Commits its own changes, and only after the pictures: RestorationRequestOnSqliteTest has the rest.
            'POST restoration-requests' => [201, $customer(fn (): array => [['photo' => self::photo(), 'note' => 'The lid is broken.', 'request_key' => (string) Str::uuid()]])],
            'POST contact-us' => [201, $customer(fn (): array => [['subject' => 'Delivery', 'message' => 'When?', 'image' => self::photo()]])],
            'POST support-conversations' => [201, $customer(fn (): array => [['subject' => 'Delivery', 'body' => 'When?', 'image' => self::photo()]])],
            'POST support-conversations/{conversation}/messages' => [201, $customer(fn (Customer $customer, User $user, self $test): array => [
                ['body' => 'Any news?', 'image' => self::photo()], $conversation($test),
            ])],
            'POST support-conversations/{conversation}/read' => [200, $customer(fn (Customer $customer, User $user, self $test): array => [[], $conversation($test)])],
            'POST scene/customer-edit/{sceneEdit}/used-in-order' => [200, $customer(fn (Customer $customer): array => [[], CustomerSceneEdit::query()->create([
                'customer_id' => $customer->id, 'image_path' => 'scenes/mine.png', 'prompt' => 'In a courtyard', 'source_type' => 'upload',
            ])->id])],
        ];

        return array_combine(array_keys($writes), array_map(fn (string $route, array $case): array => [$route, ...$case], array_keys($writes), $writes));
    }

    private function write(string $route, array $body, ?int $id = null): TestResponse
    {
        [$method, $path] = explode(' ', $route);

        return $this->json($method, '/api/customers/'.preg_replace('/\{\w+\}/', (string) $id, $path), $body);
    }

    private static function photo(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('photo.png', base64_decode(self::PNG_BASE64, true));
    }

    /** Another connection to the same database, which does not wait. */
    private function otherRequest(): PDO
    {
        return new PDO('sqlite:'.$this->folder.'/store.sqlite', options: [PDO::ATTR_TIMEOUT => 0, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    }
}
