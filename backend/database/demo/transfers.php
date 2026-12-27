<?php

/*
 * What the places of the demo shop send each other beside the goods they asked the warehouse for (#420).
 */
return [
    // From, to. The branches mostly help each other, and some pieces go to the online store or back to the warehouse.
    'routes' => [
        ['hamidiyah', 'salihiyah'], ['hamidiyah', 'bab-sharqi'], ['salihiyah', 'hamidiyah'], ['salihiyah', 'bab-sharqi'],
        ['bab-sharqi', 'hamidiyah'], ['bab-sharqi', 'salihiyah'], ['hamidiyah', 'online'], ['salihiyah', 'online'], ['bab-sharqi', 'warehouse'],
    ],

    'lost' => [
        'لم نجدها في السيارة ولا في الفرعين.',
        'انكسرت في الطريق ولا تصلح للبيع.',
        'سُلّمت مع بضاعة عميل بالخطأ ولم تعد.',
    ],

    /*
     * How the transfers of the last days stand. `left` and the others are days before the last one: the goods
     * leave, some of them arrive, and the sender finds the missing piece. What has no figure has not happened.
     */
    'open' => [
        ['from' => 'hamidiyah', 'to' => 'bab-sharqi', 'product' => 'oval-tray', 'pieces' => 4, 'left' => 5, 'arrived' => 3],
        ['from' => 'bab-sharqi', 'to' => 'salihiyah', 'product' => 'lattice-tray', 'pieces' => 3, 'left' => 4, 'arrived' => 2, 'found' => 1],
        ['from' => 'salihiyah', 'to' => 'hamidiyah', 'product' => 'hand-mirror', 'pieces' => 3, 'left' => 1],
        ['from' => 'hamidiyah', 'to' => 'salihiyah', 'product' => 'crown-vase', 'pieces' => 2],
        ['from' => 'warehouse', 'to' => 'salihiyah', 'product' => 'octagon-box', 'pieces' => 6, 'left' => 0],
        ['from' => 'warehouse', 'to' => 'bab-sharqi', 'product' => 'jewellery-box', 'pieces' => 5, 'left' => 3, 'arrived' => 1],
    ],
];
