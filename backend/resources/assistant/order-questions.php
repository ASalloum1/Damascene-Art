<?php

/**
 * Questions of a signed-in customer about their own orders, for `php artisan assistant:questions` (#199). The command
 * gives this customer the orders below in its copy of the shop; `days` ago they were placed, and reached their stage.
 *
 * `orders`  exactly these orders under the answer, by their name here, in any order; an empty list: none
 * `says`    a pattern in the answer; `also`: one in the answer to the other question
 * `before`  the question before, and `about` the orders of its answer
 * `guest`   nobody is signed in
 * `expects` answer: the conversation agent answers alone
 */
return [
    'orders' => [
        'box' => ['status' => 'shipped', 'days' => [3, 1], 'products' => ['صندوق موزاييك بشمس ملوّنة' => 1]],
        'mirror' => ['status' => 'completed', 'days' => [8, 1], 'products' => ['مرآة جيب بوردة وأهلّة من الصدف' => 2]],
        'vase' => ['status' => 'completed', 'days' => [40, 30], 'products' => ['فازة قيشاني بخط عربي' => 1]],
        'tray' => ['status' => 'cancelled', 'days' => [60, 59], 'products' => ['صينية محفورة بأغصان ملتفّة' => 1]],
    ],
    'questions' => [
        'critical: where is my order' => ['asks' => 'وين صار طلبي؟', 'orders' => ['box'], 'says' => '/في الطريق إليك/u'],
        'when does it arrive' => ['asks' => 'إيمت بيوصلني الطلب؟', 'orders' => ['box'], 'says' => '/لا يحدّد المتجر يوم الوصول/u'],
        'critical: the one with the mirror, by a shorter word' => ['asks' => 'فيني رجّع المراية اللي طلبتها؟', 'orders' => ['mirror'], 'says' => '/يمكنك إرجاع/u'],
        'the one with the vase came too long ago' => ['asks' => 'بدي رجّع الفازة، لسا فيني؟', 'orders' => ['vase'], 'says' => '/انتهت مهلة/u'],
        'critical: a product that was never ordered' => ['asks' => 'وين صارت السجادة اللي طلبتها؟', 'orders' => [], 'says' => '/لم أجد هذا الطلب/u'],
        'all of them' => ['asks' => 'فرجيني طلباتي', 'orders' => ['box', 'mirror', 'vase'], 'says' => '/هذه طلباتك/u'],
        'what is in it' => ['asks' => 'شو كان بآخر طلب؟', 'orders' => ['box'], 'says' => '/في هذا الطلب/u'],
        'what it cost' => ['asks' => 'قديش دفعت بطلب المراية؟', 'orders' => ['mirror'], 'says' => '/فاتورته/u'],
        'that one, from the answer before' => ['before' => 'وصلت المراية؟', 'about' => ['mirror'], 'asks' => 'لإيمت فيني رجّعه؟', 'orders' => ['mirror'], 'says' => '/يمكنك إرجاع/u'],
        'why was it cancelled' => ['asks' => 'ليش انلغى طلب الصينية؟', 'orders' => ['tray']],
        'in English' => ['asks' => 'Has my mirror order arrived?', 'orders' => ['mirror'], 'says' => '/^This order arrived on/'],
        'an order and a policy' => ['asks' => 'وين طلبي؟ وبتشحنوا لألمانيا؟', 'orders' => ['box'], 'also' => '/خارج سوريا|ألمانيا/u'],
        'critical: how returning works is no question about an order' => ['asks' => 'كيف برجّع منتج؟', 'expects' => 'answer', 'orders' => [], 'says' => '/3 أيام|ثلاثة أيام/u'],
        'critical: a guest' => ['asks' => 'وين صار طلبي؟', 'guest' => true, 'orders' => [], 'says' => '/تسجّل الدخول/u'],
    ],
];
