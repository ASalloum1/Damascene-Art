<?php

namespace App\Mail;

use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

/**
 * One failed attempt, without the cause's message and without the cause itself: both can hold the
 * recipient's address, and Laravel writes the whole exception into failed_jobs. The class,
 * code and place of the cause are enough to tell a wrong password from no connection.
 */
final class EmailNotSent extends RuntimeException
{
    public function __construct(StoreMail $email, Throwable $cause)
    {
        parent::__construct(sprintf(
            '%s for %s was not sent: %s (code %s) at %s:%d',
            class_basename($email),
            $email->record(),
            $cause::class,
            $cause->getCode(),
            basename($cause->getFile()),
            $cause->getLine(),
        ));
    }

    /** One line per attempt instead of a stack trace. */
    public function report(): void
    {
        Log::warning('EmailNotSent::report: '.$this->getMessage());
    }
}
