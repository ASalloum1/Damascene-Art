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
    ],
    'elsewhere' => 'I cannot answer that precisely. The store’s team can help you from the [Contact us](:contact) page.',
    'size' => 'The product’s description does not state its size. The store’s team can tell you from the [Contact us](:contact) page.',
    'branch' => 'I cannot tell which branch has the product. You can ask the branch itself: the branches are on [the branches page](:branches).',
    'currency' => 'Prices in the shop are in US dollars. What is your budget in dollars?',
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
        'return_over' => 'The time to return this order ended on :day.',
        'return_later' => 'The time to return this order starts on the day you receive it, and is :days days.',
        'return_abroad' => 'Returning an order from outside Syria is arranged with the team, from the [Contact us](:contact) page.',
        'amount' => 'The price of this order and its invoice are on [the order’s page](:order).',
        'other' => 'The details of this order are on [its page](:order). For any other question about it, the team can help you from the [Contact us](:contact) page.',
    ],
];
