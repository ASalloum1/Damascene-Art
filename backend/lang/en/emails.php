<?php

return [
    'store_name' => 'Damascene Art',
    'contact' => 'Contact us',
    'invoice' => [
        'subject' => 'Invoice for your order :number',
        'title' => 'Thank you. We have received your order',
        'preview' => 'Order total :total. Here are your products, delivery address and payment method.',
        'invoice' => 'Order invoice',
        'number' => 'Order number',
        'date' => 'Order date',
        'deliver_to' => 'Deliver to',
        'customer_name' => 'Customer name',
        'phone' => 'Phone number',
        'address' => 'Address',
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
        'check_address' => 'Please check your address and phone number, and contact us before we ship if anything is wrong.',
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
        'intro' => 'Your order :number has been cancelled.',
        'nothing_owed' => 'There is nothing to pay for this order.',
        'button' => 'View order',
    ],

    'store_rating' => [
        'subject' => 'How was our service on order :number?',
        'intro' => 'Your order :number has been delivered. Thank you for choosing us.',
        'ask' => 'How was our service: communication, packaging and delivery? Your rating takes just a moment.',
        'button' => 'Rate the store',
    ],

    'activation' => [
        'subject' => 'Activate your Damascene Art account',
        'intro' => 'One step left: press the button to activate your account, then sign in.',
        'button' => 'Activate account',
        'validity' => 'This link is valid for 24 hours and can be used once.',
        'not_you' => 'If you did not request an account, ignore this email.',
    ],

    'account_exists' => [
        'subject' => 'You already have a Damascene Art account',
        'intro' => 'We received a request for an account with this email, but you already have an active one. Sign in with your current password.',
        'button' => 'Sign in',
        'forgot_password' => 'Forgot your password? Choose a new one.',
        'not_you' => 'Nothing has changed in your account. If you did not request this, ignore this email.',
    ],

    'password_reset' => [
        'subject' => 'Choose a new password for your Damascene Art account',
        'intro' => 'We received a request for a new password for your account. Press the button to choose one, then sign in with it.',
        'button' => 'Choose a new password',
        'validity' => 'This link is valid for one hour and can be used once.',
        'not_you' => 'If you did not request this, ignore this email and your password will not change.',
    ],

    'email_change' => [
        'subject' => 'Confirm your new Damascene Art email',
        'intro' => 'We received a request to use this email for an account at our store. Press the button to confirm it, then sign in with it.',
        'button' => 'Confirm email',
        'validity' => 'This link is valid for 24 hours and can be used once.',
        'not_you' => 'If you did not request this, ignore this email and your address will not be used for any account.',
    ],
];
