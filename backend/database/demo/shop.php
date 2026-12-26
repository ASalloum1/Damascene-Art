<?php

/*
 * The demo shop's plan (#420): where it sells, who works there and how the past months went. What it
 * sells is in products.php beside it. `php artisan demo:build` reads both, so a change here is a change
 * in the shop.
 */
return [
    'categories' => [
        'shell-boxes' => ['name' => 'صناديق صدف', 'name_en' => 'Shell inlay boxes'],
        'mosaic-boxes' => ['name' => 'صناديق موزاييك', 'name_en' => 'Mosaic boxes'],
        'shell-trays' => ['name' => 'صواني صدف', 'name_en' => 'Shell inlay trays'],
        'mosaic-trays' => ['name' => 'صواني موزاييك', 'name_en' => 'Mosaic trays'],
        'bags' => ['name' => 'شناتي خشب', 'name_en' => 'Wooden bags'],
        'backgammon' => ['name' => 'طاولات زهر', 'name_en' => 'Backgammon sets'],
        'tables' => ['name' => 'طاولات خشب', 'name_en' => 'Wooden tables'],
        'vases' => ['name' => 'فازات قيشاني', 'name_en' => 'Ceramic vases'],
        'cups' => ['name' => 'فناجين قيشاني', 'name_en' => 'Ceramic cups'],
        'mirrors' => ['name' => 'مرايا صدف', 'name_en' => 'Shell inlay mirrors'],
        'brass' => ['name' => 'مصبات نحاس', 'name_en' => 'Brass coffee pots'],
        'keychains' => ['name' => 'بورتيكليه', 'name_en' => 'Keychains and small gifts'],
    ],

    'products' => require __DIR__.'/products.php',

    /*
     * The store's own numbers, as the site's footer shows them (frontend/customer-guest/src/utils/storeContact.js).
     * Every branch has them.
     */
    'phone' => '+963 937 257 257',
    'landline' => '+963 11 224 2521',

    /*
     * The branches of the approved «فروعنا» design (#364). `pace` is how strong each weekday is there, Saturday first; 0 is a day off.
     */
    'branches' => [
        'hamidiyah' => [
            'name' => 'فرع الحميدية', 'name_en' => 'Hamidiyah Branch',
            'address' => 'دمشق القديمة، سوق الحميدية', 'address_en' => 'Al Hamidiyah Souq, Old Damascus',
            'description' => 'في آخر السوق باتجاه الجامع الأموي.', 'description_en' => 'At the end of the souq, towards the Umayyad Mosque.',
            'lat' => 33.5116, 'lng' => 36.3041, 'opens' => '10:00', 'closes' => '20:00', 'off' => [5],
            'manager' => 'mazen', 'pace' => [1.5, 0.8, 0.7, 0.9, 1.0, 1.7, 0],
        ],
        'salihiyah' => [
            'name' => 'فرع الصالحية', 'name_en' => 'Salihiyah Branch',
            'address' => 'دمشق، شارع الصالحية، قرب ساحة عرنوس', 'address_en' => 'Al Salihiyah Street, near Arnous Square, Damascus',
            'description' => 'المدخل من جهة السوق، بجانب ممر المشاة.', 'description_en' => 'Enter from the market side, beside the pedestrian entrance.',
            'lat' => 33.5217, 'lng' => 36.2929, 'opens' => '10:00', 'closes' => '22:00', 'off' => [5],
            'manager' => 'rana', 'pace' => [1.2, 0.9, 0.9, 1.0, 1.1, 1.5, 0],
        ],
        'bab-sharqi' => [
            'name' => 'فرع باب شرقي', 'name_en' => 'Bab Sharqi Branch',
            'address' => 'دمشق القديمة، الشارع المستقيم', 'address_en' => 'Straight Street, Old Damascus',
            'description' => 'على يمينك بعد الدخول من باب شرقي.', 'description_en' => 'On your right as you enter through the Eastern Gate.',
            'lat' => 33.5087, 'lng' => 36.3155, 'opens' => '11:00', 'closes' => '21:00', 'off' => [0],
            'manager' => 'george', 'pace' => [1.2, 0, 0.5, 0.6, 0.8, 1.3, 1.8],
        ],
    ],

    // The emails are the ones the repository's own test accounts use today.
    'staff' => [
        'admin' => ['first_name' => 'سامر', 'last_name' => 'الحلبي', 'email' => 'admin@example.com', 'type' => 'admin'],
        'online' => ['first_name' => 'لين', 'last_name' => 'الخطيب', 'email' => 'online.manager@example.com', 'type' => 'online-manager'],
        'mazen' => ['first_name' => 'مازن', 'last_name' => 'الدقاق', 'email' => 'manager1@example.com', 'type' => 'store-manager'],
        'rana' => ['first_name' => 'رنا', 'last_name' => 'شحادة', 'email' => 'manager2@example.com', 'type' => 'store-manager'],
        'george' => ['first_name' => 'جورج', 'last_name' => 'خوري', 'email' => 'manager3@example.com', 'type' => 'store-manager'],
    ],

    /*
     * Branch invoices and online orders in each of the three full months before the running one, oldest
     * first, then the running month at its full pace: the build takes the part of it that has passed.
     */
    'months' => [
        'hamidiyah' => [46, 38, 54, 66],
        'salihiyah' => [30, 26, 34, 42],
        'bab-sharqi' => [14, 11, 18, 24],
        'online' => [26, 22, 34, 44],
    ],
];
