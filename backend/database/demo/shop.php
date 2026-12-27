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
     * The branches of the approved «فروعنا» design (#364).
     */
    'branches' => [
        'hamidiyah' => [
            'name' => 'فرع الحميدية', 'name_en' => 'Hamidiyah Branch',
            'address' => 'دمشق القديمة، سوق الحميدية', 'address_en' => 'Al Hamidiyah Souq, Old Damascus',
            'description' => 'في آخر السوق باتجاه الجامع الأموي.', 'description_en' => 'At the end of the souq, towards the Umayyad Mosque.',
            'lat' => 33.5116, 'lng' => 36.3041, 'opens' => '10:00', 'closes' => '20:00',
            'manager' => 'mazen',
        ],
        'salihiyah' => [
            'name' => 'فرع الصالحية', 'name_en' => 'Salihiyah Branch',
            'address' => 'دمشق، شارع الصالحية، قرب ساحة عرنوس', 'address_en' => 'Al Salihiyah Street, near Arnous Square, Damascus',
            'description' => 'المدخل من جهة السوق، بجانب ممر المشاة.', 'description_en' => 'Enter from the market side, beside the pedestrian entrance.',
            'lat' => 33.5217, 'lng' => 36.2929, 'opens' => '10:00', 'closes' => '22:00',
            'manager' => 'rana',
        ],
        'bab-sharqi' => [
            'name' => 'فرع باب شرقي', 'name_en' => 'Bab Sharqi Branch',
            'address' => 'دمشق القديمة، الشارع المستقيم', 'address_en' => 'Straight Street, Old Damascus',
            'description' => 'على يمينك بعد الدخول من باب شرقي.', 'description_en' => 'On your right as you enter through the Eastern Gate.',
            'lat' => 33.5087, 'lng' => 36.3155, 'opens' => '11:00', 'closes' => '21:00',
            'manager' => 'george',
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
     * When the products came to the shop, in days before its last one. The products not named here were there from
     * the first day. A branch in `asked_by` had them first: its manager proposed them, and the admin agreed.
     */
    'waves' => [
        ['days_ago' => 322, 'products' => ['brass-pair', 'brass-three-smooth', 'red-cup']],
        ['days_ago' => 290, 'products' => ['oval-hand-mirror', 'pocket-mirror-flower', 'pocket-mirror-tulip', 'jasmine-necklace']],
        ['days_ago' => 236, 'products' => ['geometric-bag', 'star-table', 'flower-table', 'smooth-tray']],
        ['days_ago' => 205, 'products' => ['manners-vase', 'heart-vase'], 'asked_by' => 'salihiyah'],
        ['days_ago' => 178, 'products' => ['soul-vase', 'footed-vase', 'coral-cup']],
        ['days_ago' => 143, 'products' => ['square-star-box', 'hexagon-box', 'mosaic-chest']],
        ['days_ago' => 118, 'products' => ['sun-box'], 'asked_by' => 'bab-sharqi'],
        ['days_ago' => 101, 'products' => ['fine-table', 'round-table-set', 'nested-table-set']],
        ['days_ago' => 72, 'products' => ['brass-three-hammered', 'brass-cream-set', 'brass-red-set']],
        ['days_ago' => 44, 'products' => ['carved-flower-box', 'purple-flower-box', 'leaf-box']],
        ['days_ago' => 27, 'products' => ['two-handle-vase', 'wide-vase', 'eye-vase']],
        ['days_ago' => 16, 'products' => ['anchor-keychain'], 'asked_by' => 'hamidiyah'],
        ['days_ago' => 6, 'products' => ['jasmine-keychain', 'hamsa-keychain', 'backgammon-keychain']],
    ],

    'proposals' => require __DIR__.'/proposals.php',

    /*
     * The boxes of the demo film (#410): alike, at clearly different prices, and always on the online store's own
     * shelf, so its manager can send one without waiting for a branch. The main customer has bought and
     * reviewed none of them.
     */
    'film_boxes' => ['sun-box', 'square-star-box', 'mosaic-chest'],

    'mishaps' => require __DIR__.'/mishaps.php',

    /*
     * How much each place sells. `year` is its invoices or online orders in each month of the calendar, January
     * first, without the feasts and once the shop is known. `at_first` is the part of that it had in
     * the first month of the story. `pace` is how strong each weekday is, Saturday first; 0 is a day off.
     */
    'sales' => [
        'hamidiyah' => ['at_first' => 0.55, 'pace' => [1.5, 0.8, 0.7, 0.9, 1.0, 1.7, 0], 'year' => [36, 34, 36, 40, 40, 44, 52, 54, 45, 33, 59, 54]],
        'salihiyah' => ['at_first' => 0.5, 'pace' => [1.2, 0.9, 0.9, 1.0, 1.1, 1.5, 0], 'year' => [26, 25, 26, 27, 27, 28, 31, 33, 29, 22, 39, 33]],
        'bab-sharqi' => ['at_first' => 0.4, 'pace' => [1.2, 0, 0.5, 0.6, 0.8, 1.3, 1.8], 'year' => [12, 11, 12, 15, 13, 14, 18, 19, 14, 10, 21, 17]],
        // People shop on the website at the weekend.
        'online' => ['at_first' => 0.35, 'pace' => [1.4, 0.9, 0.8, 0.9, 1.0, 1.2, 1.7], 'year' => [22, 22, 23, 23, 22, 24, 27, 27, 25, 19, 39, 27]],
    ],

    /*
     * The feasts that change the days around them. The dates of Ramadan and the two Eids are the ones of the
     * Umm al-Qura calendar, which the announced ones can differ from by a day.
     */
    'feasts' => [
        'ramadan' => ['2025-03-01', '2026-02-18', '2027-02-08', '2028-01-28', '2029-01-16'],
        'eid-al-fitr' => ['2025-03-30', '2026-03-20', '2027-03-09', '2028-02-26', '2029-02-14'],
        'eid-al-adha' => ['2025-06-06', '2026-05-27', '2027-05-16', '2028-05-05', '2029-04-24'],
        'mothers-day' => ['2025-03-21', '2026-03-21', '2027-03-21', '2028-03-21', '2029-03-21'],
        'christmas' => ['2025-12-25', '2026-12-25', '2027-12-25', '2028-12-25', '2029-12-25'],
    ],

    // From which day to which, counted from the feast, and how many times its usual sales each place has on them.
    'feast_days' => [
        ['ramadan', 0, 18, ['hamidiyah' => 0.7, 'salihiyah' => 0.75, 'bab-sharqi' => 0.9, 'online' => 0.9]],
        ['eid-al-fitr', -10, -1, ['hamidiyah' => 1.7, 'salihiyah' => 1.7, 'bab-sharqi' => 1.1, 'online' => 1.5]],
        ['eid-al-fitr', 0, 2, ['hamidiyah' => 0.25, 'salihiyah' => 0.25, 'bab-sharqi' => 0.5, 'online' => 0.5]],
        ['mothers-day', -7, 0, ['hamidiyah' => 1.5, 'salihiyah' => 1.9, 'bab-sharqi' => 1.6, 'online' => 1.9]],
        ['eid-al-adha', -9, -1, ['hamidiyah' => 1.5, 'salihiyah' => 1.5, 'bab-sharqi' => 1.1, 'online' => 1.4]],
        ['eid-al-adha', 0, 3, ['hamidiyah' => 0.25, 'salihiyah' => 0.25, 'bab-sharqi' => 0.6, 'online' => 0.5]],
        ['christmas', -14, -1, ['hamidiyah' => 1.3, 'salihiyah' => 1.45, 'bab-sharqi' => 1.75, 'online' => 1.4]],
    ],
];
