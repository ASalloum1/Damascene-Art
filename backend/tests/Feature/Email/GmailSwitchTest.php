<?php

namespace Tests\Feature\Email;

use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\View;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** When the store sends real email: only by choice, only fully configured, never from tests (#380). */
class GmailSwitchTest extends TestCase
{
    private const HOSTILE = ['MAIL_MAILER' => 'gmail', 'GMAIL_ADDRESS' => 'sentinel@shop.internal', 'GMAIL_APP_PASSWORD' => 'sentinel-password'];

    /** @return array<string, array{string}> */
    public static function reservedAddresses(): array
    {
        return array_map(fn (string $address): array => [$address], [
            'example.com' => 'customer1@example.com',
            'its subdomain' => 'customer1@mail.Example.NET',
            'example.org' => 'customer1@example.org',
            '.test' => 'customer1@shop.test',
            '.example' => 'customer1@shop.example',
            '.invalid' => 'customer1@shop.invalid',
            '.localhost' => 'customer1@shop.localhost',
            'localhost' => 'customer1@localhost',
        ]);
    }

    #[DataProvider('reservedAddresses')]
    public function test_gmail_never_gets_an_address_reserved_for_tests(string $address): void
    {
        $this->recordGmail();

        Mail::to($address)->send(new SampleMail);

        $this->assertCount(0, Mail::mailer()->getSymfonyTransport()->messages());
    }

    public function test_gmail_sends_to_other_addresses_even_ones_that_look_similar(): void
    {
        $this->recordGmail();

        foreach (['buyer@shop.internal', 'buyer@notexample.com', 'buyer@example.com.shop.internal'] as $address) {
            Mail::to($address)->send(new SampleMail);
        }

        $this->assertCount(3, Mail::mailer()->getSymfonyTransport()->messages());
    }

    public function test_a_local_mailer_still_records_emails_to_test_addresses(): void
    {
        View::addNamespace('email-tests', __DIR__.'/views');

        Mail::to('customer1@example.com')->send(new SampleMail);

        $this->assertCount(1, Mail::mailer()->getSymfonyTransport()->messages());
    }

    public function test_selecting_gmail_with_a_setting_missing_stops_the_application_and_names_it(): void
    {
        $noPassword = $this->runPhp(['artisan', 'about'], ['GMAIL_APP_PASSWORD' => ''] + self::HOSTILE);
        $this->assertNotSame(0, $noPassword->getExitCode());
        $output = $noPassword->getOutput().$noPassword->getErrorOutput();
        $this->assertStringContainsString('GMAIL_APP_PASSWORD', $output);
        $this->assertStringNotContainsString('GMAIL_ADDRESS', $output);
        $this->assertStringNotContainsString('sentinel', $output);

        $neither = $this->runPhp(['artisan', 'about'], ['GMAIL_ADDRESS' => '', 'GMAIL_APP_PASSWORD' => ''] + self::HOSTILE);
        $this->assertStringContainsString('GMAIL_ADDRESS, GMAIL_APP_PASSWORD', $neither->getOutput().$neither->getErrorOutput());

        $complete = $this->runPhp(['artisan', 'config:show', 'mail.default'], self::HOSTILE);
        $this->assertSame(0, $complete->getExitCode());
        $this->assertStringContainsString('gmail', $complete->getOutput());
    }

    public function test_having_the_credentials_does_not_turn_sending_on(): void
    {
        $shown = $this->runPhp(['artisan', 'config:show', 'mail.default'], ['MAIL_MAILER' => ''] + self::HOSTILE);

        $this->assertStringContainsString('log', $shown->getOutput());
        $this->assertStringNotContainsString('gmail', $shown->getOutput());
    }

    public function test_the_tracked_template_sends_nothing_and_holds_no_credentials(): void
    {
        $template = file_get_contents(base_path('.env.example'));

        foreach (['MAIL_MAILER=log', 'GMAIL_ADDRESS=', 'GMAIL_APP_PASSWORD='] as $line) {
            $this->assertMatchesRegularExpression('/^'.$line.'$/m', $template);
        }
    }

    public function test_the_test_suite_ignores_gmail_settings_of_the_machine(): void
    {
        if (getenv('EMAIL_ISOLATION_PROBE')) {
            $this->assertSame(':memory:', config('database.connections.sqlite.database'));
            $this->assertSame('array', config('mail.default'));
            $this->assertSame('', (string) config('mail.mailers.gmail.username').config('mail.mailers.gmail.password'));

            return;
        }

        // Laravel reads a cached configuration instead of every environment variable.
        $cached = sys_get_temp_dir().'/damascene-config-'.bin2hex(random_bytes(6)).'.php';
        $hostile = ['APP_CONFIG_CACHE' => $cached] + self::HOSTILE;
        try {
            $this->assertSame(0, $this->runPhp(['artisan', 'config:cache'], $hostile + ['DB_DATABASE' => '/sentinel/store.sqlite'])->getExitCode());
            $this->assertStringContainsString('sentinel-password', file_get_contents($cached));

            $probe = $this->runPhp(
                ['vendor/bin/phpunit', '--filter', __FUNCTION__, 'tests/Feature/Email/GmailSwitchTest.php'],
                $hostile + ['EMAIL_ISOLATION_PROBE' => '1'],
            );
        } finally {
            @unlink($cached);
        }

        $this->assertSame(0, $probe->getExitCode(), $probe->getOutput());
        $this->assertStringContainsString('OK (1 test', $probe->getOutput());
    }

    /** Gmail is the active mailer, but its messages stay in memory. */
    private function recordGmail(): void
    {
        View::addNamespace('email-tests', __DIR__.'/views');
        config(['mail.default' => 'gmail', 'mail.mailers.gmail.transport' => 'array', 'mail.mailers.gmail.from.address' => 'store@shop.internal']);
    }

    private function runPhp(array $command, array $env): Process
    {
        $process = new Process([PHP_BINARY, ...$command], base_path(), $env + ['COLUMNS' => '300']);
        $process->run();

        return $process;
    }
}
