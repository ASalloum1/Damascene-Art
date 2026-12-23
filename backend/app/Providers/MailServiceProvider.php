<?php

namespace App\Providers;

use App\Mail\CaptureTransport;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\ServiceProvider;
use RuntimeException;
use Symfony\Component\Mime\Address;

/** Where emails go: the local log, Gmail, or the E2E stacks' folder (ADR 0054). */
class MailServiceProvider extends ServiceProvider
{
    /** These keep the email on this machine, so they may take any address. */
    private const LOCAL_MAILERS = ['log', 'array', 'capture'];

    public function boot(): void
    {
        $this->requireGmailSettings();
        Mail::extend('capture', fn (array $config): CaptureTransport => new CaptureTransport((string) ($config['path'] ?? '')));
        Event::listen(MessageSending::class, $this->refuseReservedAddresses(...));
    }

    /** Fails closed: with Gmail selected and a setting missing, nothing starts. */
    private function requireGmailSettings(): void
    {
        if (config('mail.default') !== 'gmail') {
            return;
        }

        $missing = array_keys(array_filter([
            'GMAIL_ADDRESS' => config('mail.mailers.gmail.username'),
            'GMAIL_APP_PASSWORD' => config('mail.mailers.gmail.password'),
        ], fn (mixed $value): bool => trim((string) $value) === ''));

        if ($missing !== []) {
            throw new RuntimeException('MAIL_MAILER=gmail, but these settings are missing or empty: '.implode(', ', $missing).'. Set them, or set MAIL_MAILER=log to send nothing.');
        }
    }

    /**
     * Demo accounts use addresses that can never exist, and Gmail can stop an account from sending for
     * about a day when many of its emails cannot be delivered (https://support.google.com/mail/answer/22839).
     * Returning false makes Laravel drop the message.
     */
    private function refuseReservedAddresses(MessageSending $event): ?bool
    {
        if (in_array($event->data['mailer'] ?? null, self::LOCAL_MAILERS, true)) {
            return null;
        }

        $message = $event->message;
        foreach ([...$message->getTo(), ...$message->getCc(), ...$message->getBcc()] as $address) {
            if ($this->isReserved($address)) {
                Log::info('MailServiceProvider::refuseReservedAddresses: an email to an address reserved for tests was not sent.');

                return false;
            }
        }

        return null;
    }

    /** RFC 2606 and RFC 6761: no mailbox can exist under these names. */
    private function isReserved(Address $address): bool
    {
        $domain = strtolower(substr(strrchr($address->getAddress(), '@'), 1));

        return preg_match('/(^|\.)(example\.(com|net|org)|test|example|invalid|localhost)$/', $domain) === 1;
    }
}
