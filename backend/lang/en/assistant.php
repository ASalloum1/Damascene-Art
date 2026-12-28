<?php

/**
 * What the assistant says when the shop's data decides, or when a model's own words cannot stand (App\Services\assistant).
 * `:shop`, `:custom`, `:contact` and `:branches` are addresses of pages.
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
    'failed' => 'I could not search the products right now. You can look through them on [the shop page](:shop).',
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
];
