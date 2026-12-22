<?php

namespace App\Mail;

use RuntimeException;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\AbstractTransport;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\MessageConverter;

/**
 * Keeps each email as one JSON file instead of sending it. The E2E stacks use it, and
 * frontend/tests/support/capturedEmails.mjs reads the files.
 */
final class CaptureTransport extends AbstractTransport
{
    public function __construct(private readonly string $folder)
    {
        parent::__construct();
    }

    protected function doSend(SentMessage $message): void
    {
        if ($this->folder === '') {
            throw new RuntimeException('MAIL_CAPTURE_PATH is not set.');
        }
        if (! is_dir($this->folder)) {
            mkdir($this->folder, 0700, true);
        }

        // Pictures are read only when the message is written out, so a missing one fails here like in SMTP.
        $message->toString();
        $email = MessageConverter::toEmail($message->getOriginalMessage());
        $file = $this->folder.'/'.sprintf('%.6F', microtime(true)).'-'.bin2hex(random_bytes(4));
        // Renamed when complete, so a reader never meets half a file.
        file_put_contents($file.'.partial', json_encode([
            'to' => array_map(fn (Address $address): string => $address->getAddress(), $email->getTo()),
            'from_name' => $email->getFrom()[0]->getName(),
            'subject' => $email->getSubject(),
            'html' => $email->getHtmlBody(),
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
        rename($file.'.partial', $file.'.json');
    }

    public function __toString(): string
    {
        return 'capture';
    }
}
