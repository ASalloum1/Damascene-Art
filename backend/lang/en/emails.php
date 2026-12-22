<?php

return [
    'store_name' => 'Damascene Art',

    'activation' => [
        'subject' => 'Activate your Damascene Art account',
        'intro' => 'One step left: press the button to activate your account, then sign in.',
        'button' => 'Activate account',
        'validity' => 'The link is valid for 24 hours and works once.',
        'not_you' => 'If you did not ask for an account at our store, ignore this email and no account will be activated with your address.',
    ],

    'account_exists' => [
        'subject' => 'You already have a Damascene Art account',
        'intro' => 'Someone asked for an account with this email, and you already have an active one. Sign in with your current password.',
        'button' => 'Sign in',
        'forgot_password' => 'Forgot your password? Choose a new one.',
        'not_you' => 'Nothing changed in your account. If it was not you who asked, ignore this email.',
    ],

    'password_reset' => [
        'subject' => 'Choose a new password for your Damascene Art account',
        'intro' => 'Someone asked for a new password for your account. Press the button to choose one, then sign in with it.',
        'button' => 'Choose a new password',
        'validity' => 'The link is valid for one hour and works once.',
        'not_you' => 'If it was not you who asked, ignore this email and your password stays as it is.',
    ],
];
