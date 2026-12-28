<?php

/**
 * Wishes for a picture of a product, for `php artisan assistant:questions` (#199). No picture is made: what is checked is the card.
 *
 * `page`    the product whose page is open beside the window
 * `before`  the question before, and `card` the card of its answer, for `product`
 * `picture` what the card has to hold: `kind`, `product` (a name, or null when the customer has to choose first), `text`,
 *           `hand`, `craft`, and `wish` as a pattern; null: no card, the conversation agent answers alone
 * `rows`    a pattern that every product to choose from has in its name
 */
$tray = 'صينية بيضوية مزخرفة';
$vase = 'فازة قيشاني بخط عربي';

return [
    'critical: a name on the tray whose page is open' => ['page' => $tray, 'asks' => 'فيك تكتبلي اسم ليان عليها بالخط الكوفي؟', 'picture' => ['kind' => 'writing', 'product' => $tray, 'text' => 'ليان', 'hand' => 'kufi', 'craft' => null, 'wish' => '/^$/']],
    'critical: a name on some tray' => ['asks' => 'بدي صينية هدية لأمي ومكتوب عليها اسمها سعاد', 'picture' => ['kind' => 'writing', 'product' => null, 'text' => 'سعاد'], 'rows' => '/صينية/u'],
    'critical: a product in the room' => ['page' => $vase, 'asks' => 'كيف بتطلع هي الفازة بالصالون عندي؟', 'picture' => ['kind' => 'room', 'product' => $vase, 'text' => '']],
    'critical: the picture before, changed' => [
        'before' => 'اكتبلي ليان على الصينية بالصدف', 'product' => $tray, 'card' => ['kind' => 'writing', 'text' => 'ليان', 'hand' => null, 'craft' => 'shell', 'wish' => ''],
        'asks' => 'خليها بالليزر، والاسم أكبر', 'picture' => ['kind' => 'writing', 'product' => $tray, 'text' => 'ليان', 'craft' => 'laser', 'wish' => '/أكبر/u'],
    ],
    'critical: how a custom order works is a question for the store texts' => ['asks' => 'إذا بدي اسم محفور على صندوق، كيف بيتم الطلب المخصص؟', 'picture' => null],
];
