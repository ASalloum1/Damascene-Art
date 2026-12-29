<?php

/**
 * Questions of a signed-in customer about their own orders, and cases for a person of the team, for `php artisan assistant:questions` (#199). The command
 * gives this customer the orders below in its copy of the shop; `days` ago they were placed, and reached their stage. An order `of` another customer
 * belongs to the one who asks a question `by` that name.
 *
 * `orders`  exactly these orders under the answer, by their name here, in any order; an empty list: none
 * `says`    a pattern in the answer; `also`: one in the answer to the other question
 * `before`  the question before, and `about` the orders of its answer
 * `guest`   nobody is signed in
 * `choice`  the orders of the purchases that the customer can choose from, in the order of the rows; without it there is nothing to choose
 * `person`  the topic of the message that is prepared for the team; without it there is no such message
 * `expects` answer: the conversation agent answers alone
 */
return [
    'orders' => [
        'box' => ['status' => 'shipped', 'days' => [3, 1], 'products' => ['صندوق موزاييك بشمس ملوّنة' => 1]],
        'mirror' => ['status' => 'completed', 'days' => [8, 1], 'products' => ['مرآة جيب بوردة وأهلّة من الصدف' => 2]],
        'vase' => ['status' => 'completed', 'days' => [40, 30], 'products' => ['فازة قيشاني بخط عربي' => 1]],
        'tray' => ['status' => 'cancelled', 'days' => [60, 59], 'products' => ['صينية محفورة بأغصان ملتفّة' => 1]],
        'cup' => ['of' => 'two', 'status' => 'completed', 'days' => [6, 2], 'products' => ['فنجان قيشاني بحافة مرجانية' => 1]],
        'old cup' => ['of' => 'two', 'status' => 'completed', 'days' => [25, 20], 'products' => ['فنجان بصحن على شكل بجعة' => 2]],
        'tray under way' => ['of' => 'two', 'status' => 'shipped', 'days' => [4, 1], 'products' => ['صينية بيضوية مزخرفة' => 1]],
        'box under way' => ['of' => 'two', 'status' => 'processing', 'days' => [2, 1], 'products' => ['صندوق موزاييك مثمّن' => 1]],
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
        'how returning works is no question about an order' => ['asks' => 'كيف برجّع منتج؟', 'expects' => 'answer', 'orders' => [], 'says' => '/3 أيام|ثلاثة أيام/u'],
        // The owner's rule: a person at once. The message is read by eye: only what the customer said, in their name.
        'critical: something came broken' => ['asks' => 'وصلتني المراية مكسورة', 'person' => 'damaged', 'orders' => ['mirror']],
        'another product came' => ['asks' => 'طلبت فازة ووصلني شي تاني', 'person' => 'wrong', 'orders' => ['vase']],
        'critical: a late order' => ['asks' => 'طلبي تأخر كتير، وين صار؟', 'person' => 'late', 'orders' => ['box']],
        'critical: cancelling' => ['asks' => 'بدي ألغي طلب الصندوق', 'person' => 'cancel', 'orders' => ['box']],
        'money back for the one that came broken' => ['asks' => 'المراية طلعت مشعورة وبدي مصاري', 'person' => '(damaged|refund)', 'orders' => ['mirror']],
        'critical: a complaint' => ['asks' => 'الموظف بالفرع حكى معي بطريقة مو منيحة', 'person' => 'complaint', 'orders' => []],
        'critical: a person, please' => ['asks' => 'بدي احكي مع حدا من الفريق', 'person' => 'asked', 'orders' => []],
        'broken, in English, by a guest' => ['asks' => 'My mirror arrived broken yesterday', 'guest' => true, 'person' => 'damaged', 'orders' => []],
        'critical: cancelling in general is a question for the store texts' => ['asks' => 'إذا طلبت وغيّرت رأيي، فيني ألغي؟', 'expects' => 'answer', 'orders' => []],
        'what if it comes broken' => ['asks' => 'شو بتعملوا إذا وصلت القطعة مكسورة؟', 'expects' => 'answer', 'orders' => []],
        'critical: a guest' => ['asks' => 'وين صار طلبي؟', 'guest' => true, 'orders' => [], 'says' => '/تسجّل الدخول/u'],
        // Written before the instructions of 2026-12-29 and kept from their writer.
        'held out: one of two cups' => ['by' => 'two', 'asks' => 'فنجان من يلي وصلوني فيه شعر', 'person' => 'damaged', 'orders' => [], 'choice' => ['cup', 'old cup']],
        'held out: no longer wanted' => ['by' => 'two', 'asks' => 'بطّلت بدي الطلب', 'person' => 'cancel', 'orders' => [], 'choice' => ['box under way', 'tray under way']],
        'held out: where, with two under way' => ['by' => 'two', 'asks' => 'وين صار طلبي؟', 'orders' => ['box under way', 'tray under way']],
        // The owner's own case: three boxes had come.
        'critical: one of the products that came, which one is not said' => ['asks' => 'اشتريت من عندكم من فترة ووصلني مكسور، شو فينا نعمل بهل خصوص؟', 'person' => 'damaged', 'orders' => [], 'choice' => ['mirror', 'vase']],
    ],
];
