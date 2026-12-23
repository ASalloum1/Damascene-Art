<?php

namespace App\Mail;

use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** A staff member's private answer to a customer's review. */
class ReviewReplyMail extends StoreMail
{
    /** The reply saves nothing else, so its first write must be able to wait for another request's. */
    public $afterCommit = true;

    /** @param string $reviewKind 'store' or 'product'; the two kinds number their reviews separately */
    public function __construct(
        public readonly string $reviewKind,
        public readonly int $reviewId,
        public readonly string $emailSubject,
        public readonly string $reply,
        public readonly string $customerName,
    ) {}

    public function record(): string
    {
        return "{$this->reviewKind} review {$this->reviewId}";
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: $this->emailSubject);
    }

    public function content(): Content
    {
        return new Content(view: 'emails.review-reply');
    }
}
