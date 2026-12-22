<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Default Mailer
    |--------------------------------------------------------------------------
    |
    | This option controls the default mailer that is used to send all email
    | messages unless another mailer is explicitly specified when sending
    | the message. All additional mailers can be configured within the
    | "mailers" array. Examples of each type of mailer are provided.
    |
    */

    'default' => env('MAIL_MAILER') ?: 'log',

    // The queue connection for emails alone; empty means the default one. The E2E stacks set `sync`
    // and run no worker: a worker's writes would make SQLite refuse requests that are under way.
    'queue_connection' => env('MAIL_QUEUE_CONNECTION') ?: null,

    // How many times a day a customer can ask for the invoice of one order again (#382).
    'invoice_resends_per_day' => 3,

    // PROTOTYPE (#381): "a", "b" or "c", the look of the order invoice until the owner chooses.
    // The chosen one then becomes the shared layout and this setting goes away.
    'invoice_design' => env('INVOICE_DESIGN') ?: 'a',

    /*
    |--------------------------------------------------------------------------
    | Mailer Configurations
    |--------------------------------------------------------------------------
    |
    | Here you may configure all of the mailers used by your application plus
    | their respective settings. Several examples have been configured for
    | you and you are free to add your own as your application requires.
    |
    | Laravel supports a variety of mail "transport" drivers that can be used
    | when delivering an email. You may specify which one you're using for
    | your mailers below. You may also add additional mailers if needed.
    |
    | Supported: "smtp", "sendmail", "mailgun", "ses", "ses-v2",
    |            "postmark", "resend", "log", "array",
    |            "failover", "roundrobin"
    |
    */

    'mailers' => [

        // Writes the whole email to the local log and sends nothing.
        'log' => [
            'transport' => 'log',
            'channel' => env('MAIL_LOG_CHANNEL'),
        ],

        // Real sending, from the store's Gmail account with an app password. Only
        // MAIL_MAILER=gmail turns it on. Port 465 is TLS from the first byte.
        'gmail' => [
            'transport' => 'smtp',
            'scheme' => 'smtps',
            'host' => 'smtp.gmail.com',
            'port' => 465,
            'username' => env('GMAIL_ADDRESS'),
            'password' => env('GMAIL_APP_PASSWORD'),
            // Seconds for the connection and for each answer. The dev worker (queue:listen) has
            // no job timeout, so this alone keeps a silent server from holding the queue.
            'timeout' => 15,
            'from' => ['address' => env('GMAIL_ADDRESS'), 'name' => 'Damascene Art'],
        ],

        // One JSON file per email in a folder, for the E2E stacks.
        'capture' => [
            'transport' => 'capture',
            'path' => env('MAIL_CAPTURE_PATH'),
        ],

        'array' => [
            'transport' => 'array',
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Global "From" Address
    |--------------------------------------------------------------------------
    |
    | You may wish for all emails sent by your application to be sent from
    | the same address. Here you may specify a name and address that is
    | used globally for all emails that are sent by your application.
    |
    */

    'from' => [
        'address' => 'no-reply@example.com',
        'name' => 'Damascene Art',
    ],

];
