<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Services\Auth\Google\GooglePicture;
use App\Services\customers\ProfilePhotoService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as OutgoingRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CustomerAccountSteps;
use Tests\Concerns\GoogleSignInSteps;
use Tests\TestCase;

/** #392 (ADR 0057): the customer's picture at Google becomes the profile photo, once. */
class GooglePictureTest extends TestCase
{
    use CustomerAccountSteps;
    use GoogleSignInSteps;
    use RefreshDatabase;

    /** The person of GoogleSignInSteps. */
    private const GOOGLE_ID = '100000000000000000001';

    private const PICTURE = 'https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        $this->setUpGoogle();
    }

    public function test_a_new_customer_gets_a_sharp_copy_of_their_google_picture(): void
    {
        $picture = UploadedFile::fake()->image('google.jpg', 256, 256)->getContent();
        Http::fake(['lh3.googleusercontent.com/*' => Http::response($picture)]);

        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk()
            ->assertJsonPath('data.user.google_picture_waiting', true)
            ->assertJsonPath('data.user.profile_photo_url', null);
        $url = $this->takeGooglePicture()->assertOk()->json('data.profile.profile_photo_url');

        $this->assertStringStartsWith('/storage/profile-photos/', $url);
        $this->assertSame($picture, Storage::disk('public')->get(Str::after($url, '/storage/')));
        Http::assertSent(fn (OutgoingRequest $sent): bool => $sent->url() === 'https://lh3.googleusercontent.com/a/ACg8ocTest=s256-c');
        $this->getJson('/api/customers/me')->assertOk()
            ->assertJsonPath('data.user.google_picture_waiting', false)
            ->assertJsonPath('data.user.profile_photo_url', $url);
        $this->getJson('/api/customers/profile')->assertOk()->assertJsonPath('data.profile.profile_photo_url', $url);
    }

    public function test_a_customer_who_has_a_photo_keeps_it(): void
    {
        $this->googleHasThePicture();
        $this->account('huda_haddad@gmail.com', ['google_id' => self::GOOGLE_ID, 'profile_photo_path' => 'profile-photos/mine.jpg']);

        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk()
            ->assertJsonPath('data.user.google_picture_waiting', false)
            ->assertJsonPath('data.user.profile_photo_url', '/storage/profile-photos/mine.jpg');
        $this->takeGooglePicture()->assertOk()->assertJsonPath('data.profile.profile_photo_url', '/storage/profile-photos/mine.jpg');
        $this->assertPictureNeverAskedFor();
    }

    public function test_a_picture_that_the_customer_removed_does_not_come_back(): void
    {
        $this->googleHasThePicture();
        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk();
        $this->assertNotNull($this->takeGooglePicture()->assertOk()->json('data.profile.profile_photo_url'));
        $this->deleteJson('/api/customers/profile/photo')->assertOk();
        $this->assertSame([], Storage::disk('public')->allFiles());

        $this->assertNoPictureAtTheNextSignIn();
    }

    /** The first time has passed all the same: a picture added at Google later is not a choice made here. */
    public function test_a_google_account_without_a_picture_the_first_time_brings_none_later(): void
    {
        $this->googleHasThePicture();
        $this->signInWithGoogle()->assertOk()->assertJsonPath('data.user.google_picture_waiting', false);
        $this->takeGooglePicture()->assertOk()->assertJsonPath('data.profile.profile_photo_url', null);

        $this->assertNoPictureAtTheNextSignIn();
        $this->assertPictureNeverAskedFor();
    }

    /** Before the page has asked for Google's picture, in another tab for example. */
    #[TestWith([false])]
    #[TestWith([true])]
    public function test_a_photo_that_the_customer_chose_meanwhile_wins(bool $removed): void
    {
        $this->googleHasThePicture();
        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk();
        $mine = $this->post('/api/customers/profile/photo', ['photo' => UploadedFile::fake()->image('me.png')])
            ->assertOk()->json('data.profile.profile_photo_url');
        if ($removed) {
            $this->deleteJson('/api/customers/profile/photo')->assertOk();
        }

        $this->takeGooglePicture()->assertOk()->assertJsonPath('data.profile.profile_photo_url', $removed ? null : $mine);
        $this->assertPictureNeverAskedFor();
    }

    public function test_a_photo_that_the_customer_uploads_during_the_download_wins(): void
    {
        Http::fake(['lh3.googleusercontent.com/*' => function () {
            User::query()->update(['profile_photo_path' => 'profile-photos/mine.jpg']);

            return Http::response(UploadedFile::fake()->image('google.jpg')->getContent());
        }]);
        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk();

        $this->takeGooglePicture()->assertOk()->assertJsonPath('data.profile.profile_photo_url', '/storage/profile-photos/mine.jpg');
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    /** Two tabs, which both read the account before either asked Google. */
    public function test_the_picture_is_fetched_once_for_two_requests_at_once(): void
    {
        $this->googleHasThePicture();
        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk();

        foreach ([User::query()->sole(), User::query()->sole()] as $account) {
            app(GooglePicture::class)->take($account);
        }
        Http::assertSentCount(2); // the sign-in and one picture
    }

    /** The public disk returns false on a failed write instead of throwing. */
    public function test_a_picture_that_the_disk_cannot_store_leaves_the_account_without_a_photo(): void
    {
        $this->googleHasThePicture();
        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk();
        Storage::disk('public')->makeDirectory('profile-photos');
        $folder = Storage::disk('public')->path('profile-photos');
        chmod($folder, 0555);
        try {
            $this->takeGooglePicture()->assertServiceUnavailable();
        } finally {
            chmod($folder, 0755);
        }

        $this->getJson('/api/customers/me')->assertOk()->assertJsonPath('data.user.profile_photo_url', null);
    }

    /** GoogleExistingAccountTest has the same for an account that waits for its activation link. */
    public function test_a_refused_sign_in_does_not_count_as_the_first_time(): void
    {
        $this->googleHasThePicture();
        $account = $this->account('huda_haddad@gmail.com', ['google_id' => self::GOOGLE_ID, 'status' => 'disabled']);
        $this->signInWithGoogle()->assertForbidden();

        $account->forceFill(['status' => 'active'])->save();
        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk()->assertJsonPath('data.user.google_picture_waiting', true);
        $this->assertNotNull($this->takeGooglePicture()->assertOk()->json('data.profile.profile_photo_url'));
    }

    public static function foreignAddresses(): array
    {
        return array_map(fn (string $address): array => [$address], [
            'http://lh3.googleusercontent.com/a/ACg8ocTest=s96-c',
            'https://example.com/a/ACg8ocTest=s96-c',
            'https://lh3.googleusercontent.com.example.com/a/ACg8ocTest=s96-c',
            'https://lh3.googleusercontent.com@example.com/a/ACg8ocTest=s96-c',
            'https://lh3.googleusercontent.com:8443/a/ACg8ocTest=s96-c',
            // Anybody can rent a machine with a name like this one.
            'https://1.2.0.192.bc.googleusercontent.com/a/ACg8ocTest=s96-c',
            '//lh3.googleusercontent.com/a/ACg8ocTest=s96-c',
            'file:///etc/passwd',
        ]);
    }

    #[DataProvider('foreignAddresses')]
    public function test_only_googles_picture_host_is_asked(string $address): void
    {
        Http::fake(['*' => Http::response(UploadedFile::fake()->image('google.jpg')->getContent())]);

        $this->assertSignsInWithoutAPicture($address);
        $this->assertPictureNeverAskedFor();
    }

    public function test_a_redirect_is_not_followed(): void
    {
        Http::fake([
            'lh3.googleusercontent.com/*' => Http::response(status: 302, headers: ['Location' => 'https://example.com/picture.jpg']),
            'example.com/*' => Http::response(UploadedFile::fake()->image('google.jpg')->getContent()),
        ]);

        $this->assertSignsInWithoutAPicture();
        Http::assertNotSent(fn (OutgoingRequest $sent): bool => str_contains($sent->url(), 'example.com'));
    }

    #[TestWith(['a page'])]
    #[TestWith(['a moving picture'])]
    #[TestWith(['nothing'])]
    #[TestWith(['a large picture'])]
    #[TestWith(['an error'])]
    #[TestWith(['no answer'])]
    public function test_the_sign_in_goes_on_when_google_gives_no_picture_that_we_can_use(string $answer): void
    {
        $picture = UploadedFile::fake()->image('google.jpg')->getContent();
        Http::fake(['lh3.googleusercontent.com/*' => match ($answer) {
            'a page' => Http::response('<html><script>alert(1)</script></html>', headers: ['Content-Type' => 'image/jpeg']),
            'a moving picture' => Http::response(UploadedFile::fake()->image('google.gif')->getContent()),
            'nothing' => Http::response(''),
            'a large picture' => Http::response(str_pad($picture, ProfilePhotoService::MAX_KILOBYTES * 1024 + 1, "\0")),
            'an error' => Http::response($picture, 404),
            'no answer' => Http::failedConnection(),
        }]);

        $this->assertSignsInWithoutAPicture();
        Http::assertSent(fn (OutgoingRequest $sent): bool => str_starts_with($sent->url(), 'https://lh3.googleusercontent.com/'));
    }

    /** Nobody documents how the address is built, so one that ends differently is used as Google gave it. */
    #[TestWith(['https://lh3.googleusercontent.com/-Test/AAAAAAAAAAI/photo.jpg?sz=50'])]
    #[TestWith(['https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c-k'])]
    public function test_an_address_in_another_form_is_used_as_it_is(string $address): void
    {
        $this->googleHasThePicture();
        $this->signInWithGoogle(['picture' => $address])->assertOk();

        $this->assertNotNull($this->takeGooglePicture()->assertOk()->json('data.profile.profile_photo_url'));
        Http::assertSent(fn (OutgoingRequest $sent): bool => $sent->url() === $address);
    }

    public function test_a_long_address_is_not_cut(): void
    {
        $this->googleHasThePicture();
        $long = 'https://lh3.googleusercontent.com/a/'.str_repeat('ACg8', 200);
        $this->signInWithGoogle(['picture' => $long.'=s96-c'])->assertOk();

        $this->takeGooglePicture()->assertOk();
        Http::assertSent(fn (OutgoingRequest $sent): bool => $sent->url() === $long.'=s256-c');
    }

    /** Against a real connection, as the two after it, because a faked answer has no size or speed. */
    public function test_a_picture_of_the_largest_size_is_taken(): void
    {
        $limit = ProfilePhotoService::MAX_KILOBYTES * 1024;
        [$sent, , $url] = $this->takePictureFromAServerThat(<<<PHP
        ob_start();
        imagejpeg(imagecreatetruecolor(256, 256));
        \$sent = fwrite(\$connection, str_pad(ob_get_clean(), {$limit}, "\\0"));
        PHP);

        $this->assertSame($limit, $sent);
        $this->assertNotNull($url);
        $this->assertSame($limit, Storage::disk('public')->size(Str::after($url, '/storage/')));
    }

    public function test_a_download_without_an_end_stops_at_the_size_limit(): void
    {
        [$sent, $seconds, $url] = $this->takePictureFromAServerThat(<<<'PHP'
        $sent = 0;
        $part = str_repeat("\0", 65536);
        while ($written = @fwrite($connection, $part)) {
            $sent += $written;
        }
        PHP);

        $limit = ProfilePhotoService::MAX_KILOBYTES * 1024;
        $this->assertNull($url);
        $this->assertGreaterThan($limit, $sent);
        // What the two sockets hold between them comes on top.
        $this->assertLessThan(3 * $limit, $sent);
        $this->assertLessThan(3, $seconds);
    }

    /** Each byte comes in time, all of them together do not. */
    public function test_a_slow_download_stops_after_a_few_seconds(): void
    {
        [$sent, $seconds, $url] = $this->takePictureFromAServerThat(<<<'PHP'
        $sent = 0;
        while (@fwrite($connection, "\0")) {
            $sent++;
            usleep(100000);
        }
        PHP);

        $this->assertNull($url);
        $this->assertGreaterThan(10, $sent);
        $this->assertLessThan(4, $seconds);
    }

    public function test_only_a_signed_in_customer_can_ask_for_the_picture(): void
    {
        $this->takeGooglePicture()->assertUnauthorized();
    }

    private function googleHasThePicture(): void
    {
        Http::fake(['lh3.googleusercontent.com/*' => Http::response(UploadedFile::fake()->image('google.jpg', 256, 256)->getContent())]);
    }

    /** The customer is in, without a photo and without a second try. The log says why, and nothing about them. */
    private function assertSignsInWithoutAPicture(string $address = self::PICTURE): void
    {
        $lines = [];
        Log::listen(function (MessageLogged $line) use (&$lines): void {
            $lines[] = $line->message.json_encode($line->context, JSON_UNESCAPED_SLASHES);
        });
        $this->signInWithGoogle(['picture' => $address])->assertOk();
        $this->takeGooglePicture()->assertOk()->assertJsonPath('data.profile.profile_photo_url', null);

        $this->getJson('/api/customers/me')->assertOk()
            ->assertJsonPath('data.user.google_picture_waiting', false)->assertJsonPath('data.user.profile_photo_url', null);
        $this->assertSame([], Storage::disk('public')->allFiles());
        $this->assertCount(1, $lines);
        foreach ([$address, 'ACg8oc', 'huda', 'Huda', self::GOOGLE_ID] as $private) {
            $this->assertStringNotContainsString($private, $lines[0]);
        }
        $asked = count(Http::recorded());
        $this->takeGooglePicture()->assertOk();
        Http::assertSentCount($asked);
    }

    /**
     * @param  string  $answer  PHP that writes to $connection until the site hangs up, and counts in $sent
     * @return array{int, float, string|null} what the server sent, the seconds that the customer's request took, and the photo
     */
    private function takePictureFromAServerThat(string $answer): array
    {
        $server = proc_open([PHP_BINARY, '-r', <<<'PHP'
        $server = stream_socket_server('tcp://127.0.0.1:0');
        echo explode(':', stream_socket_get_name($server, false))[1], "\n";
        $connection = stream_socket_accept($server, 20);
        fread($connection, 8192);
        fwrite($connection, "HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nConnection: close\r\n\r\n");

        PHP.$answer."\necho \$sent, \"\\n\";"], [1 => ['pipe', 'w']], $pipes);
        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk();
        config(['services.google.test_server' => 'http://127.0.0.1:'.trim(fgets($pipes[1]))]);
        Http::allowStrayRequests(['http://127.0.0.1:*']);

        $started = microtime(true);
        $url = $this->takeGooglePicture()->assertOk()->json('data.profile.profile_photo_url');
        $seconds = microtime(true) - $started;
        $sent = (int) fgets($pipes[1]);
        proc_close($server);

        return [$sent, $seconds, $url];
    }

    private function assertPictureNeverAskedFor(): void
    {
        Http::assertNotSent(fn (OutgoingRequest $sent): bool => $sent->url() !== self::GOOGLE_TOKENS);
    }

    private function assertNoPictureAtTheNextSignIn(): void
    {
        $this->postJson('/api/customers/logout')->assertNoContent();
        $this->bootstrapCustomerCsrf();
        $this->signInWithGoogle(['picture' => self::PICTURE])->assertOk()
            ->assertJsonPath('data.user.google_picture_waiting', false)->assertJsonPath('data.user.profile_photo_url', null);
        $this->takeGooglePicture()->assertOk()->assertJsonPath('data.profile.profile_photo_url', null);
    }

    private function takeGooglePicture(): TestResponse
    {
        return $this->postJson('/api/customers/profile/photo/google');
    }
}
