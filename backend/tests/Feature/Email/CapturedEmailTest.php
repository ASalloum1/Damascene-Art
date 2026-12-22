<?php

namespace Tests\Feature\Email;

use App\Jobs\TranslateProductName;
use App\Mail\EmailNotSent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\View;
use Tests\TestCase;

/** The E2E stacks' settings: emails go to a folder, without a queue worker (frontend/e2e-stack.mjs). */
class CapturedEmailTest extends TestCase
{
    use RefreshDatabase;

    private string $folder;

    protected function setUp(): void
    {
        parent::setUp();
        View::addNamespace('email-tests', __DIR__.'/views');
        $this->folder = sys_get_temp_dir().'/damascene-captured-'.bin2hex(random_bytes(6));
        config([
            'queue.default' => 'database',
            'mail.default' => 'capture',
            'mail.mailers.capture.path' => $this->folder,
            'mail.queue_connection' => 'sync',
            'app.storefront_url' => 'http://127.0.0.1:5999',
        ]);
    }

    protected function tearDown(): void
    {
        array_map('unlink', glob($this->folder.'/*'));
        @rmdir($this->folder);
        parent::tearDown();
    }

    public function test_only_emails_run_without_a_worker_and_each_becomes_one_readable_file(): void
    {
        TranslateProductName::dispatch(1);
        Mail::to('customer1@example.com')->locale('ar')->send(new SampleMail('عرض الطلب'));
        Mail::to('customer1@example.com')->locale('en')->send(new SampleMail);

        $this->assertSame(1, DB::table('jobs')->count(), 'the translation still waits for a worker');
        $files = glob($this->folder.'/*');
        $this->assertCount(2, $files);
        $this->assertSame([], preg_grep('/\.json$/', $files, PREG_GREP_INVERT), 'no half-written file is left');
        // Names sort in the order the emails left.
        [$arabic, $english] = array_map(fn (string $file): array => json_decode(file_get_contents($file), true), $files);
        $this->assertSame(['customer1@example.com'], $arabic['to']);
        $this->assertSame('Damascene Art', $arabic['from_name']);
        $this->assertSame('طلبك', $arabic['subject']);
        $this->assertStringContainsString('عرض الطلب', $arabic['html']);
        $this->assertStringContainsString('http://127.0.0.1:5999/orders/12?from=email', $arabic['html']);
        $this->assertSame('Your order', $english['subject']);
    }

    public function test_an_email_whose_picture_is_missing_fails_here_as_it_does_through_smtp(): void
    {
        $picture = UploadedFile::fake()->image('piece.png');
        Mail::to('customer1@example.com')->send(new SampleMail(picture: $picture->getPathname()));
        $this->assertCount(1, glob($this->folder.'/*'));

        $this->assertThrows(
            fn () => Mail::to('customer1@example.com')->send(new SampleMail(picture: $this->folder.'/gone.png')),
            EmailNotSent::class,
        );
        $this->assertCount(1, glob($this->folder.'/*'));
    }
}
