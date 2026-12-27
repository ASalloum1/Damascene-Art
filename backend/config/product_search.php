<?php

return [

    /*
     * The search engine, Meilisearch (ADR 0062). It is optional: without a key, and while it does
     * not answer, the search reads the database. The URL is where `npm run dev` starts it.
     */
    'url' => env('MEILISEARCH_URL', 'http://127.0.0.1:7700'),
    'key' => env('MEILISEARCH_KEY', ''),

    /*
     * Words that customers use for the same product or material, one group a line (#418).
     * A product whose name or category has one of them is found by all of them, with the
     * search engine and without it. Spelling is free here: «ال», signs, ة/ه, ى/ي and plurals
     * with «ات» or `s` are the same word already. No word may stand in two groups.
     */
    'same_words' => [
        // Products
        ['صندوق', 'صناديق'],
        ['علبة', 'علب'],
        ['صينية', 'صواني'],
        ['شنتة', 'شنطة', 'شناتي', 'شنط', 'حقيبة', 'حقائب'],
        ['فازة', 'مزهرية'],
        ['مرآة', 'مراية', 'مرايا'],
        ['فنجان', 'فناجين'],
        ['مبخرة', 'مباخر'],
        ['صحن', 'صحون'],
        ['شمعة', 'شموع'],
        ['فانوس', 'فوانيس'],
        ['إبريق', 'أباريق'],
        ['محارم', 'مناديل'],
        ['دلة', 'دلتين', 'دلال', 'مصب'],
        ['طاولة', 'طربيزة'],
        ['زهر', 'نرد'],
        ['طقم', 'أطقم'],
        ['إسوارة', 'سوار', 'أساور'],
        ['عقد', 'قلادة', 'قلائد', 'سنسال'],
        ['بورتيكليه', 'ميدالية', 'تعليقة', 'علاقة', 'مفتاح', 'مفاتيح'],
        ['مجوهرات', 'حلي'],
        ['هدية', 'هدايا'],
        ['bag', 'handbag', 'purse', 'clutch'],
        ['jewellery', 'jewelry'],
        ['pot', 'dallah'],
        ['bracelet', 'bangle'],
        ['necklace', 'pendant'],
        ['keychain', 'keyring'],
        // Materials
        ['موزاييك', 'فسيفساء'],
        ['قيشاني', 'سيراميك'],
        ['صدف', 'صدفي', 'صدفية', 'لؤلؤ'],
        ['خشب', 'خشبي', 'خشبية'],
        ['نحاس', 'نحاسي', 'نحاسية'],
        ['shell', 'pearl'],
        ['wood', 'wooden'],
        ['copper', 'brass'],
    ],

    /* Words between the words that name something: a search leaves them out. */
    'linking_words' => [
        'و', 'في', 'من', 'مع', 'على', 'عن', 'الى', 'او', 'يا',
        'a', 'an', 'and', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with',
    ],

];
