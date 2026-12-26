<?php

/*
 * The discount codes of the demo shop (#420). The app has no dates for a code: the admin switches it on and off,
 * and so does the story. `on` and `off` are a day of the year, or a number of days before (or after) a feast
 * of shop.php. A code without `on` works from the first day, and one with `on` => null is written and still waits.
 */
return [
    // Everybody can use these. `where` says who hears about the code: the customers of the branches, of the website, or both.
    'public' => [
        ['code' => 'SHAM10', 'name' => 'خصم الزوار 10%', 'type' => 'percentage', 'value' => 10, 'where' => 'branches'],
        ['code' => 'WELCOME10', 'name' => 'خصم الطلب الأول 10%', 'type' => 'percentage', 'value' => 10, 'where' => 'first order'],
        ['code' => 'GIFT15', 'name' => 'حسم 15 دولاراً على الهدايا', 'type' => 'fixed', 'value' => 15, 'where' => 'website'],
        ['code' => 'MAMA12', 'name' => 'هدية عيد الأم 12%', 'type' => 'percentage', 'value' => 12, 'where' => 'everywhere', 'on' => ['mothers-day', -14], 'off' => ['mothers-day', 1]],
        ['code' => 'EID10', 'name' => 'حسم العيد 10 دولارات', 'type' => 'fixed', 'value' => 10, 'where' => 'everywhere', 'on' => ['eid-al-adha', -12], 'off' => ['eid-al-adha', 4]],
        ['code' => 'SUMMER20', 'name' => 'خصم الصيف 20%', 'type' => 'percentage', 'value' => 20, 'where' => 'everywhere', 'on' => '07-01', 'off' => '09-01'],
        ['code' => 'SCHOOL5', 'name' => 'حسم 5 دولارات للطلاب', 'type' => 'fixed', 'value' => 5, 'where' => 'branches', 'on' => '09-05', 'off' => '10-10'],
        ['code' => 'SPRING15', 'name' => 'خصم الربيع 15%', 'type' => 'percentage', 'value' => 15, 'where' => 'everywhere', 'on' => null],
    ],

    // For one customer each, by their place in customers.php, and how many days ago they got it. `off` is the day the admin switched it off again.
    'personal' => [
        ['code' => 'LAYAN15', 'name' => 'هدية لعميلة دائمة 15%', 'type' => 'percentage', 'value' => 15, 'customer' => 0, 'days_ago' => 40],
        ['code' => 'SALMA10', 'name' => 'اعتذار عن تأخر الطلب 10 دولارات', 'type' => 'fixed', 'value' => 10, 'customer' => 10, 'days_ago' => 310, 'off' => 250],
        ['code' => 'TARIQ20', 'name' => 'شكر على أول طلب جملة 20%', 'type' => 'percentage', 'value' => 20, 'customer' => 13, 'days_ago' => 205, 'off' => 130],
        ['code' => 'DIMA25', 'name' => 'تعويض عن قطعة مكسورة 25 دولاراً', 'type' => 'fixed', 'value' => 25, 'customer' => 20, 'days_ago' => 88],
        ['code' => 'ZIAD10', 'name' => 'هدية عيد ميلاد 10%', 'type' => 'percentage', 'value' => 10, 'customer' => 29, 'days_ago' => 21],
    ],
];
