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
        // Seconds for a whole question, all the calls that it takes together (ChatbotService limits each one).
        'timeout' => (int) env('CHATBOT_TIMEOUT', 20),
        'health_timeout' => (int) env('CHATBOT_HEALTH_TIMEOUT', 5),
        // Which agents may answer (App\Services\assistant\Assistant::AGENTS). `picture` stays off until the window of
        // the customer site has the card that it answers with (#199).
        'agents' => array_map(trim(...), explode(',', (string) env('CHATBOT_AGENTS', 'products,orders,person'))),
        // Messages per minute per IP on POST /api/chat and /api/customers/chat together.
        'per_minute' => (int) env('CHATBOT_PER_MINUTE', 10),
    ],

    // ai-services/scene-generation, proxied by the customer and staff scene routes. SCENE_SERVICE_API_KEY
    // must equal the service's own SCENE_SERVICE_API_KEY. A product in a room takes 21 to 34 s, and one
    // generation once ran past 120 s (2026-12-08). The service ends its Gemini call at 170 s
    // (GEMINI_TIMEOUT_SECONDS), so this timeout stays above it and the image is not lost.
    'scene' => [
        'url' => env('SCENE_SERVICE_URL', ''),
        'api_key' => env('SCENE_SERVICE_API_KEY', ''),
        'timeout' => (int) env('SCENE_SERVICE_TIMEOUT', 180),
        'themes_timeout' => (int) env('SCENE_SERVICE_THEMES_TIMEOUT', 10),
        // Per customer, on POST /api/customers/scene/customer-edit (each call is billed; a product in a
        // room costs about 0.06 USD, ADR 0026).
        'customer_edit_per_minute' => (int) env('SCENE_CUSTOMER_EDIT_PER_MINUTE', 5),
        'customer_edit_per_day' => (int) env('SCENE_CUSTOMER_EDIT_PER_DAY', 5),
        // Per customer, on GET /api/customers/scene/customer-edits (read on every editor open).
        'customer_edit_list_per_minute' => (int) env('SCENE_CUSTOMER_EDIT_LIST_PER_MINUTE', 30),
        // Per staff user, shared by POST /api/staff/scene/marketing and the branch request route.
        'staff_per_minute' => (int) env('SCENE_STAFF_PER_MINUTE', 5),
        'staff_per_day' => (int) env('SCENE_STAFF_PER_DAY', 60),
    ],

    'visual_search' => [
        'url' => env('VISUAL_SEARCH_SERVICE_URL'),
        // Shared secret sent as X-API-Key (the service's VISUAL_SEARCH_API_KEY).
        'api_key' => env('VISUAL_SEARCH_API_KEY', ''),
        'timeout' => env('VISUAL_SEARCH_TIMEOUT', 30),
    ],

    // ai-services/mosaic-restore (ADR 0059). Only the queue calls it, one picture after another (ADR 0060);
    // MOSAIC_SERVICE_API_KEY must equal the service's own. Without the key nothing is sent.
    'mosaic' => [
        'url' => env('MOSAIC_SERVICE_URL', 'http://127.0.0.1:18004'),
        'api_key' => env('MOSAIC_SERVICE_API_KEY', ''),
        // The service gives up on a picture after 600 s (MOSAIC_TIME_LIMIT_SECONDS) and says so. This is
        // for the case in which it does not.
        'give_up_after' => (int) env('MOSAIC_GIVE_UP_AFTER', 660),
        // Per customer: new pictures a business day, and requests a minute (refused pictures, corners and
        // repeats included).
        'per_day' => (int) env('MOSAIC_PER_DAY', 10),
        'per_minute' => (int) env('MOSAIC_PER_MINUTE', 10),
        // The share of the box's LID (`damage_share`, 0..1) from which the page warns that a proposal for such a
        // large damage is less certain. It refuses nothing. The refusal of a painted area is about the share of
        // the whole PICTURE: DamageMask::MAX_SHARE_OF_PICTURE.
        'large_damage_share' => (float) env('MOSAIC_LARGE_DAMAGE_SHARE', 0.40),
    ],

    'typesafe' => [
        'api_key' => env('TYPESAFE_API_KEY', ''),
    ],

    // «الدخول عبر Google» (ADR 0057). The button shows only when both keys are set.
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID', ''),
        'client_secret' => env('GOOGLE_CLIENT_SECRET', ''),
        // Stands in for Google in the E2E tests. GoogleClient reads it only in a test environment.
        'test_server' => env('GOOGLE_TEST_SERVER', ''),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
