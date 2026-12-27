<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\Factory as Queue;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * Every email the store sends (ADR 0054). A caller only says what happened. An email about an
 * order takes its recipient and language from the order, with $this->to(...)->locale(...) in its
 * constructor. An account email gets both from its caller:
 *
 *     Mail::send(new OrderCancelledMail($order));
 *     Mail::to($user->email)->locale('en')->send(new ActivationMail(...));
 *
 * The email is saved in the same transaction as the change it belongs to. One that is the whole
 * action sets $afterCommit = true. It is encrypted, and tried again over 24 hours while sending
 * fails. No failure shows the address or the content anywhere.
 *
 * Use neither ShouldBeUnique nor Mail::later(). Illuminate\Mail\Mailable queues a job of its own, which
 * is not unique (SendQueuedMailable), and its later() does not go through queue() below.
 */
abstract class StoreMail extends Mailable implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable, SerializesModels;

    /** Seconds before each new attempt: 1, 4, 15 and 40 minutes, then hours; 24 hours in all. */
    private const RETRY_AFTER = [60, 240, 900, 2400, 10800, 14400, 14400, 14400, 14400, 14400];

    /** Set in queue(). This and $timeout win over the options the queue worker was started with. */
    public ?int $tries = null;

    /** Below the queue's retry_after, so a running attempt is never handed out twice. */
    public int $timeout = 60;

    /** One per queued email, the same at each attempt. Protected, so that views do not get it. */
    protected ?string $queuedId = null;

    /** The record the email is about, for the logs: a type and an ID such as "order 12", never personal data. */
    abstract public function record(): string;

    /**
     * Asked again at each attempt, hours after the event if sending was down. A false answer
     * drops the email, for instance because its order was cancelled meanwhile.
     */
    protected function stillApplies(): bool
    {
        return true;
    }

    /** @return list<int> */
    public function backoff(): array
    {
        return self::RETRY_AFTER;
    }

    public function queue(Queue $queue)
    {
        $this->connection ??= config('mail.queue_connection');
        $driver = config('queue.connections.'.($this->connection ?? config('queue.default')).'.driver');
        // The database queue saves the email in the caller's transaction: both are kept or neither
        // is. Any other queue could send it before the commit, so it gets the email afterwards.
        $this->afterCommit ??= $driver !== 'database';
        $this->queuedId = (string) Str::uuid();
        $this->tries = count(self::RETRY_AFTER) + 1;

        return parent::queue($queue);
    }

    public function send($mailer)
    {
        // SQLite only: it refuses to delete the finished job when other requests keep the worker waiting too long,
        // and the job then runs again. The file cache does not depend on the database that was busy.
        $done = $this->queuedId === null ? null : 'store-email-done:'.$this->queuedId;
        if ($done && Cache::store('file')->has($done)) {
            return null;
        }

        $this->locale ??= 'ar';
        // Laravel fixes the mailer when the email is queued. The setting at this moment decides
        // instead, so turning Gmail off also stops the emails still waiting.
        $this->mailer = null;

        try {
            $sent = $this->stillApplies() ? parent::send($mailer) : null;
        } catch (Throwable $exception) {
            // An SMTP answer can quote the address, and the queue stores and logs what is thrown here.
            throw new EmailNotSent($this, $exception);
        }
        if ($done) {
            // Reported but not thrown: a failure here would send the email again.
            rescue(fn () => Cache::store('file')->forever($done, true));
        }

        return $sent;
    }

    /** Called by the queue after the last attempt; the job is then in failed_jobs. */
    public function failed(Throwable $exception): void
    {
        Log::error('StoreMail::failed: the email was given up after its last attempt.', [
            'email' => class_basename($this),
            'record' => $this->record(),
        ]);
    }
}
