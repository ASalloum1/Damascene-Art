<?php

namespace Tests\Concerns;

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Mail;
use Symfony\Component\Mime\Email;

/** The emails that the tests' array mailer sent, oldest first, and the worker that sends queued ones. */
trait ReadsSentEmails
{
    /** @return Collection<int, Email> */
    private function sentEmails(): Collection
    {
        return Mail::mailer()->getSymfonyTransport()->messages()->map(fn ($sent) => $sent->getOriginalMessage());
    }

    /** @return Collection<int, Email> */
    private function emailsTo(string $address): Collection
    {
        return $this->sentEmails()
            ->filter(fn (Email $email): bool => $email->getTo()[0]->getAddress() === $address)
            ->values();
    }

    /** The one-time token in the latest email to an address. It is behind the #, which no server sees. */
    private function linkSentTo(string $address, string $page): string
    {
        $email = $this->emailsTo($address)->last();
        $this->assertNotNull($email, "no email to {$address}");
        $this->assertSame(1, preg_match("~/{$page}#([A-Za-z0-9_-]+)\"~", $email->getHtmlBody(), $link), "no link to /{$page} in the email");

        return $link[1];
    }

    /** One job, with the dev worker's own options (tools/dev/parts.mjs): an email's attempts must win over --tries=1. */
    private function runWorker(): void
    {
        $this->app->make(Kernel::class)->call('queue:work', ['--once' => true, '--tries' => 1, '--timeout' => 0, '--sleep' => 0]);
    }
}
