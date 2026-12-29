<?php

/**
 * What the assistant says when the shop's data decides, or when a model's own words cannot stand (App\Services\assistant).
 * `:shop`, `:custom`, `:contact`, `:branches` and `:orders` are addresses of pages.
 */
return [
    'products' => 'These are products from the shop that may suit your request.',
    'cheapest' => 'These are the lowest-priced products now that match your request.',
    'dearest' => 'These are the highest-priced products now that match your request.',
    'cheaper' => 'These cost less than the ones before.',
    'dearer' => 'These cost more than the ones before.',
    'outside' => 'I found nothing that matches your request at that price. These are the closest to it.',
    'already_cheapest' => 'Nothing that matches your request costs less right now. This is the lowest price.',
    'already_dearest' => 'Nothing that matches your request costs more right now. This is the highest price.',
    'lowest' => 'Nothing that matches your request fits this budget right now. The lowest price in :lowest. You can also send a [custom order](:custom).',
    'lowest_of' => '“:category” is :price',
    'and_in' => ', and in ',
    'nothing' => 'I found no product that matches your request right now. You can look through [all products](:shop).',
    'failed' => [
        'products' => 'I could not search the products right now. You can look through them on [the shop page](:shop).',
        'orders' => 'I could not look at your orders right now. You find them in [My orders](:orders).',
        'person' => 'I could not prepare your message right now. You can write to the team from the [Contact us](:contact) page.',
        'picture' => 'I could not prepare the picture just now. You can write what you want in a [custom order](:custom).',
    ],
    'elsewhere' => 'I cannot answer that precisely. The store’s team can help you from the [Contact us](:contact) page.',
    'size' => 'The product’s description does not state its size. The store’s team can tell you from the [Contact us](:contact) page.',
    'branch' => 'I cannot tell which branch has the product. You can ask the branch itself: the branches are on [the branches page](:branches).',
    'wood' => 'We make our products of beech, rosewood, lemon, walnut and olive wood, and each product has its own. The store’s team can tell you which wood this one is made of from the [Contact us](:contact) page.',
    'shell' => 'Our shop has products with natural shell and products with artificial shell. The store’s team can tell you which one the product you like has from the [Contact us](:contact) page.',
    'metal' => 'Writing can go on copper and brass. The store’s team can tell you how it is done from the [Contact us](:contact) page.',
    'tile' => 'Painted tile cannot be engraved, so no name, writing or logo can go on it. It can go on wood, in mother-of-pearl or by laser, and on copper and brass.',
    'currency' => 'Prices in the shop are in US dollars. What is your budget in dollars?',
    // To a customer who names a price that they believe. The figure is the shop's.
    'price' => [
        'right' => 'Yes, the price of “:name” is :price.',
        'wrong' => 'No, the price of “:name” is :price.',
        'is' => 'The price of “:name” is :price.',
        'none' => '“:name” is not available right now, so it shows no price.',
    ],
    'reasons' => [
        'cheapest' => 'The lowest price',
        'dearest' => 'The highest price',
        'above' => 'Above your budget',
        'below' => 'Below the price you named',
    ],
    // About the customer's own orders. `:order` is the page of the order, `:day` a day such as “27 December 2026”.
    'order' => [
        'sign_in' => 'To see your orders, I need you to sign in first.',
        'none' => 'I find no order from the shop in your account yet. Custom orders are in [My orders](:orders).',
        'missing' => 'I did not find this order among your latest ones. All of them, with the custom orders, are in [My orders](:orders).',
        'several' => 'These are your orders as they are in the store now.',
        'stage' => [
            'new' => 'We received your order on :day. Preparing it comes next.',
            'processing' => 'We are now preparing the order that we received on :day.',
            'shipped' => 'Your order is on its way to you. It left the store on :day.',
            'completed' => 'This order arrived on :day.',
            'cancelled' => 'This order was cancelled on :day.',
            'returned' => 'This order came back to us on :day.',
            'refused' => 'This order was not accepted: it was refused at the door on :day.',
        ],
        // Orders from before the day of each stage was kept.
        'stage_without_day' => [
            'shipped' => 'Your order is on its way to you. It has left the store.',
            'completed' => 'This order has arrived.',
            'cancelled' => 'This order was cancelled.',
            'returned' => 'This order came back to us.',
            'refused' => 'This order was not accepted: it was refused at the door.',
        ],
        'arrival' => 'The store does not set a day of arrival: it depends on the city and the shipping company. You can ask the team from the [Contact us](:contact) page.',
        'products' => 'In this order: :products.',
        'and' => ', ',
        'return_open' => 'You can return the products of this order until :day. Bring them to any branch, unused and in their original condition.',
        'return_rest' => 'You can return what you still have of this order until :day, by bringing it to any branch, unused and in its original state.',
        'return_over' => 'The time to return this order ended on :day.',
        'return_later' => 'The time to return this order starts on the day you receive it, and is :days days.',
        'return_abroad' => 'Returning an order from outside Syria is arranged with the team, from the [Contact us](:contact) page.',
        'amount' => 'The price of this order and its invoice are on [the order’s page](:order).',
        'other' => 'The details of this order are on [its page](:order). For any other question about it, the team can help you from the [Contact us](:contact) page.',
    ],
    // Handing over to the store's team. The window puts the store's own lines in place of {phone} and {whatsapp}.
    'person' => [
        'ready' => 'I wrote a message to the team for you. Read it, then send it.',
        'ready_with_photo' => 'I wrote a message to the team for you. Read it, add a photo, then send it.',
        'guest' => 'I wrote a message to the team for you. Sending it needs you to sign in. You can also call us on {phone}, or message us on WhatsApp at {whatsapp}.',
        'regret' => [
            'damaged' => 'I am sorry that the product did not reach you intact.',
            'wrong' => 'I am sorry that you did not receive what you ordered.',
            'missing' => 'I am sorry that your order did not arrive complete.',
            'late' => 'I am sorry that you are still waiting for your order.',
            'cancel' => 'I am sorry that the order no longer suits you.',
            'refund' => 'I am sorry that the order was not what you wanted.',
            'complaint' => 'I am sorry that your experience was not as it should be.',
        ],
        // The first line of the message, which the team sees in its list.
        'subject' => [
            'damaged' => 'A product arrived damaged',
            'wrong' => 'I received something else',
            'missing' => 'Something is missing from my order',
            'late' => 'My order is late',
            'cancel' => 'Cancel an order',
            'change' => 'Change an order',
            'refund' => 'Money back',
            'complaint' => 'A complaint',
            'asked' => 'A message to the team',
        ],
    ],
    // A picture of a product as the customer wishes it. The words of the customer stand in the quotation marks.
    'picture' => [
        'which' => 'Which product do you mean? Tell me its kind, such as a tray or a box, or browse [all products](:shop).',
        'none' => 'I did not find this product in the store now. You can browse [all products](:shop), or describe what you want in a [custom order](:custom).',
        'elsewhere' => 'Would you like to see it on a product of wood or copper?',
        'choose' => [
            'writing' => 'On which of these products should the words stand?',
            'change' => 'Which of these products do you mean?',
            'room' => 'Which of these products would you like to see in your room?',
        ],
        'others' => 'There are more on the [shop page](:shop).',
        'writing' => 'With pleasure. How would you like the name?',
        'room' => 'Add a photo of the place where you want to put the product, and I will show you how it looks there.',
        'again' => [
            'writing' => 'I will write “:text”:hand:craft:wish.',
            'change' => 'I will show you the product :wish.',
            'room' => 'I will show you the product in your room again, :wish.',
        ],
        'hand' => ['naskh' => ' in Naskh', 'ruqaa' => ' in Ruqaa', 'kufi' => ' in Kufic'],
        'craft' => ['shell' => ', in mother-of-pearl', 'laser' => ', engraved by laser'],
        'wish' => 'as you asked: “:wish”',
        'with' => ', changed :wish',
        'and' => ', ',
        'guest' => 'To make the picture for you, I need you to sign in first.',
    ],
];
