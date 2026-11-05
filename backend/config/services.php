<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // ai-services/damascene-chatbot, proxied by POST /api/chat.
    // The timeout stays under the chat widget's own 60 s abort, so the
    // widget gets a 503 instead of a silently dropped request.
    'chatbot' => [
        'url' => env('CHATBOT_URL', ''),
        'api_key' => env('CHATBOT_API_KEY', ''),
        'timeout' => (int) env('CHATBOT_TIMEOUT', 55),
        'health_timeout' => (int) env('CHATBOT_HEALTH_TIMEOUT', 5),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
