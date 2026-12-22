<?php

use App\Models\User;

return [

    /*
    |--------------------------------------------------------------------------
    | Authentication Defaults
    |--------------------------------------------------------------------------
    |
    | This option defines the default authentication "guard" and password
    | reset "broker" for your application. You may change these values
    | as required, but they're a perfect start for most applications.
    |
    */

    'defaults' => [
        'guard' => env('AUTH_GUARD', 'web'),
        'passwords' => env('AUTH_PASSWORD_BROKER', 'users'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Authentication Guards
    |--------------------------------------------------------------------------
    |
    | Next, you may define every authentication guard for your application.
    | Of course, a great default configuration has been defined for you
    | which utilizes session storage plus the Eloquent user provider.
    |
    | All authentication guards have a user provider, which defines how the
    | users are actually retrieved out of your database or other storage
    | system used by the application. Typically, Eloquent is utilized.
    |
    | Supported: "session"
    |
    */

    'guards' => [
        'web' => [
            'driver' => 'session',
            'provider' => 'users',
        ],
        'customer' => ['driver' => 'portal_session', 'provider' => 'users'],
        'staff' => ['driver' => 'portal_session', 'provider' => 'users'],
        'portal-browser' => ['driver' => 'portal-browser', 'provider' => 'users'],
    ],

    /*
    |--------------------------------------------------------------------------
    | User Providers
    |--------------------------------------------------------------------------
    |
    | All authentication guards have a user provider, which defines how the
    | users are actually retrieved out of your database or other storage
    | system used by the application. Typically, Eloquent is utilized.
    |
    | If you have multiple user tables or models you may configure multiple
    | providers to represent the model / table. These providers may then
    | be assigned to any extra authentication guards you have defined.
    |
    | Supported: "database", "eloquent"
    |
    */

    'providers' => [
        'users' => [
            'driver' => 'eloquent',
            'model' => env('AUTH_MODEL', User::class),
        ],

        // 'users' => [
        //     'driver' => 'database',
        //     'table' => 'users',
        // ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Resetting Passwords
    |--------------------------------------------------------------------------
    |
    | These configuration options specify the behavior of Laravel's password
    | reset functionality, including the table utilized for token storage
    | and the user provider that is invoked to actually retrieve users.
    |
    | The expiry time is the number of minutes that each reset token will be
    | considered valid. This security feature keeps tokens short-lived so
    | they have less time to be guessed. You may change this as needed.
    |
    | The throttle setting is the number of seconds a user must wait before
    | generating more password reset tokens. This prevents the user from
    | quickly generating a very large amount of password reset tokens.
    |
    */

    'passwords' => [
        'users' => [
            'provider' => 'users',
            'table' => env('AUTH_PASSWORD_RESET_TOKEN_TABLE', 'password_reset_tokens'),
            'expire' => 60,
            'throttle' => 60,
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Password Confirmation Timeout
    |--------------------------------------------------------------------------
    |
    | Here you may define the number of seconds before a password confirmation
    | window expires and users are asked to re-enter their password via the
    | confirmation screen. By default, the timeout lasts for three hours.
    |
    */

    'password_timeout' => env('AUTH_PASSWORD_TIMEOUT', 10800),

    /*
    | Login attempts per minute for each IP and portal login path. The E2E
    | stacks may raise it so a full suite's fixture logins do not trip it.
    */
    'portal_login_per_minute' => (int) env('PORTAL_LOGIN_PER_MINUTE', 10),

    /*
    | Customer registration attempts for each IP, failed ones included (#243).
    | The E2E stacks keep these values.
    */
    'customer_register_per_minute' => (int) env('CUSTOMER_REGISTER_PER_MINUTE', 10),
    'customer_register_per_hour' => (int) env('CUSTOMER_REGISTER_PER_HOUR', 60),

    /*
    | Account emails (#383, ADR 0055): how many of each kind one address gets
    | in an hour, and how often one IP can ask for them. Past the first limit
    | the answer stays the same and nothing is sent. The last one is how often
    | one IP can open the links in them.
    */
    'account_emails_per_address' => (int) env('ACCOUNT_EMAILS_PER_ADDRESS', 5),
    'account_email_requests_per_minute' => (int) env('ACCOUNT_EMAIL_REQUESTS_PER_MINUTE', 10),
    'account_email_requests_per_hour' => (int) env('ACCOUNT_EMAIL_REQUESTS_PER_HOUR', 60),
    'account_link_requests_per_minute' => (int) env('ACCOUNT_LINK_REQUESTS_PER_MINUTE', 30),
    // How often one customer can ask for another email in an hour (#385).
    'email_changes_per_account' => (int) env('EMAIL_CHANGES_PER_ACCOUNT', 5),

];
