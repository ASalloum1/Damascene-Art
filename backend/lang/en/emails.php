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
        'not_you' => 'Nothing changed in your account. If it was not you who asked, ignore this email.',
    ],

    'email_change' => [
        'subject' => 'Confirm your new Damascene Art email',
        'intro' => 'Someone asked to use this email for an account at our store. Press the button to confirm it, then sign in with it.',
        'button' => 'Confirm email',
        'validity' => 'The link is valid for 24 hours and works once.',
        'not_you' => 'If you did not ask for this, ignore this email and your address will not be used for any account.',
    ],
];
