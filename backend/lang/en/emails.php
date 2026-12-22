<?php

return [
    'store_name' => 'Damascene Art',
    'contact' => 'Contact us',
    'invoice' => [
        'subject' => 'Invoice for your order :number',
        'title' => 'Thank you! We have your order',
        'preview' => 'Order total :total. Your products, delivery address and payment are in this email.',
        'invoice' => 'Order invoice',
        'number' => 'Order number',
        'date' => 'Order date',
        'deliver_to' => 'Deliver to',
        'products' => 'Products',
        'product' => 'Product',
        'unknown_product' => 'A product no longer in the store',
        'quantity' => 'Qty',
        'quantity_of' => 'Quantity: :count',
        'comma' => ', ',
        'each' => 'each',
        'line_total' => 'Total',
        'subtotal' => 'Products subtotal',
        'discount' => 'Discount',
        'shipping' => 'Shipping',
        'wrapping' => 'Wrapping',
        'order_total' => 'Order total',
        'without_shipping' => 'Shipping is not included',
        'with_shipping' => 'The order total includes shipping.',
        'payment' => 'Payment',
        'check_address' => 'If the address or phone number is wrong, contact us before we ship.',
        'inside_syria' => [
            'title' => 'Cash on delivery',
            'text' => 'You pay the courier the order total on delivery, and the shipping cost separately.',
        ],
        'outside_syria' => [
            'title' => 'Shipping and payment outside Syria',
            'text' => 'Our team will contact you to explain the shipping method, cost and payment method. We ship only after you agree.',
            'short' => 'We will contact you about shipping and payment.',
        ],
        'view_order' => 'View order',
    ],

    'order_cancelled' => [
        'subject' => 'Your order :number was cancelled',
        'intro' => 'Your order :number was cancelled.',
        'nothing_owed' => 'You do not have to pay anything for it.',
        'button' => 'View order',
    ],

    'store_rating' => [
        'subject' => 'How was our service on order :number?',
        'intro' => 'Your order :number was delivered. Thank you for choosing us.',
        'ask' => 'How was our service: contact, packing and delivery? Your rating takes a moment.',
        'button' => 'Rate the store',
    ],

    'activation' => [
        'subject' => 'Activate your Damascene Art account',
        'intro' => 'One step left: press the button to activate your account, then sign in.',
        'button' => 'Activate account',
        'validity' => 'The link is valid for 24 hours and works once.',
        'not_you' => 'If you did not ask for an account at our store, ignore this email and no account will be activated with your address.',
        'short' => ['The link is valid for 24 hours and works once.', 'If you did not ask for an account, ignore this email.'],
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

    'email_change' => [
        'subject' => 'Confirm your new Damascene Art email',
        'intro' => 'Someone asked to use this email for an account at our store. Press the button to confirm it, then sign in with it.',
        'button' => 'Confirm email',
        'validity' => 'The link is valid for 24 hours and works once.',
        'not_you' => 'If you did not ask for this, ignore this email and your address will not be used for any account.',
    ],
];
