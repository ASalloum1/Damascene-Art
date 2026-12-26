<?php

/*
 * The custom orders and wholesale requests of the demo shop (#420): who asked, for what, and what
 * followed on which day. Together they stand at every stage a request can have. Every name is invented.
 *
 * `customer` is a place in database/demo/customers.php. In `steps`, the first figure is how many days ago it happened.
 * open: the admin reads it. say and answer: the admin and the customer write. quote: the admin sends a
 * price. accept, reject, close, ship, deliver, cancel: the decision and what comes after it.
 */
return [
    // Delivered.
    [
        'customer' => 0, 'type' => 'custom', 'budget' => 300, 'asked' => 74,
        'lines' => [['jewellery-box', 1, 'أريدها أكبر من الموجودة، 30 سم، مع حفر اسم «ليان» على الغطاء من الداخل.']],
        'steps' => [
            [73, 'open'], [73, 'say', 'أهلاً ليان، نستطيع عملها بطول 30 سم. هل تفضلين الخط الديواني أم الكوفي؟'],
            [72, 'answer', 'الديواني لو سمحت.'], [71, 'quote', 260], [70, 'answer', 'موافقة، شكراً.'], [69, 'accept', 260], [48, 'ship'], [46, 'deliver', 260],
        ],
    ],
    [
        'customer' => 17, 'type' => 'wholesale', 'budget' => 2500, 'budget_basis' => 'total', 'asked' => 88,
        'organization' => ['فندق دار الريحان', 'hotel'], 'phone' => '0999000117', 'city' => 'اللاذقية', 'customizations' => ['logo', 'gift_wrap'],
        'lines' => [['oval-tray', 12, 'مع شعار الفندق في الوسط.'], ['hand-mirror', 10, null]],
        'steps' => [
            [87, 'open'], [87, 'say', 'أرسل لنا الشعار من فضلك، وأخبرنا متى تحتاجون الكمية.'], [86, 'answer', 'أرسلته إلى واتساب المتجر، ونحتاجها خلال شهرين.'],
            [84, 'quote', 1820], [83, 'accept', 1820], [41, 'ship'], [38, 'deliver', 1820],
        ],
    ],
    // On the way to the customer, and being made.
    [
        'customer' => 21, 'type' => 'custom', 'budget' => 700, 'asked' => 47,
        'lines' => [['backgammon', 1, 'بأحجار من خشب الجوز، والحرفان ب و غ محفوران على الوجه الخارجي.']],
        'steps' => [[46, 'open'], [45, 'quote', 540], [44, 'answer', 'السعر مناسب، ابدؤوا العمل.'], [44, 'accept', 540], [3, 'ship']],
    ],
    [
        'customer' => 24, 'type' => 'wholesale', 'budget' => 60, 'budget_basis' => 'unit', 'asked' => 26,
        'organization' => ['شركة أفق للاستشارات', 'company'], 'phone' => '0999000124', 'city' => 'دمشق', 'in_days' => 20, 'customizations' => ['card', 'gift_wrap'],
        'lines' => [['hand-mirror', 25, 'هدايا لموظفات الشركة في نهاية العام.']],
        'steps' => [[25, 'open'], [25, 'quote', 1560], [23, 'answer', 'وافقت الإدارة على السعر.'], [23, 'accept', 1560]],
    ],
    [
        'customer' => 34, 'type' => 'custom', 'budget' => 450, 'asked' => 18,
        'lines' => [[null, 1, 'خزانة صغيرة للمفاتيح بباب من الموزاييك، بعرض 40 سم وارتفاع 50 سم.']],
        'steps' => [[17, 'open'], [16, 'say', 'فكرة جميلة. كم عدد المفاتيح التي تريدين تعليقها؟'], [16, 'answer', 'ثمانية تكفي.'], [14, 'quote', 380], [13, 'accept', 380]],
    ],
    // Waiting for the customer's answer to a price.
    [
        'customer' => 0, 'type' => 'custom', 'budget' => 250, 'asked' => 6,
        'lines' => [['wavy-tray', 1, 'صينية بالنقش نفسه، لكن دائرية بقطر 45 سم.']],
        'steps' => [[5, 'open'], [5, 'say', 'نستطيع عملها دائرية. تحتاج نحو ثلاثة أسابيع، هل يناسبك ذلك؟'], [4, 'answer', 'نعم، أحتاجها قبل نهاية الشهر القادم.'], [1, 'quote', 145]],
    ],
    [
        'customer' => 27, 'type' => 'wholesale', 'budget' => 3000, 'budget_basis' => 'total', 'asked' => 9,
        'organization' => ['مطعم حارة الورد', 'restaurant'], 'phone' => '0999000127', 'city' => 'دمشق', 'in_days' => 45, 'customizations' => ['logo'],
        'lines' => [['wavy-tray', 20, 'للقهوة والحلويات، مع اسم المطعم.'], ['oval-tray', 8, null]],
        'steps' => [[8, 'open'], [7, 'say', 'هل تريدون الاسم محفوراً أم مطعّماً بالصدف؟'], [6, 'answer', 'محفوراً يكفي.'], [3, 'quote', 2280]],
    ],
    // The customer answered and waits for a price.
    [
        'customer' => 30, 'type' => 'custom', 'budget' => 400, 'asked' => 5,
        'lines' => [[null, 1, 'إطار لصورة عائلية بقياس 40 × 60 سم، مطعّم بالصدف الأبيض.']],
        'steps' => [[4, 'open'], [4, 'say', 'هل تريدين الإطار بخشب فاتح أم داكن؟'], [2, 'answer', 'داكن، مثل صندوق الزهور عندكم.']],
    ],
    // The admin asked something and waits.
    [
        'customer' => 33, 'type' => 'wholesale', 'budget' => null, 'asked' => 4,
        'organization' => ['متجر نقش للهدايا', 'retailer'], 'phone' => '0999000133', 'city' => 'السويداء', 'customizations' => [],
        'lines' => [['jewellery-box', 15, null], ['petal-box', 10, null], ['crown-vase', 6, null]],
        'steps' => [[3, 'open'], [2, 'say', 'أهلاً بكم. هل تريدون الكمية دفعة واحدة أم على دفعتين؟']],
    ],
    // Read and not answered yet.
    [
        'customer' => 38, 'type' => 'custom', 'budget' => 180, 'asked' => 2,
        'lines' => [['star-clutch', 1, 'أريدها بصدف أبيض بدلاً من الأبالون، وبسلسلة معدنية للكتف.']],
        'steps' => [[1, 'open']],
    ],
    // New today and yesterday.
    [
        'customer' => 42, 'type' => 'custom', 'budget' => 320, 'asked' => 1,
        'lines' => [['flower-box', 1, 'هل يمكن عمل صندوق مثله بقفل ومفتاح؟']],
        'steps' => [],
    ],
    [
        'customer' => 46, 'type' => 'wholesale', 'budget' => 1500, 'budget_basis' => 'total', 'asked' => 0,
        'organization' => ['جمعية بيت الياسمين', 'public'], 'phone' => '0999000146', 'city' => 'دمشق', 'in_days' => 30, 'customizations' => ['card', 'other'],
        'notes' => 'نريد بطاقة عن الحرفة مع كل هدية، بالعربية والإنكليزية.',
        'lines' => [['octagon-box', 10, 'هدايا لضيوف حفل الجمعية.']],
        'steps' => [],
    ],
    // Ended without a delivery.
    [
        'customer' => 14, 'type' => 'custom', 'budget' => 90, 'asked' => 52,
        'lines' => [[null, 1, 'طاولة طعام لثمانية أشخاص مطعّمة بالكامل.']],
        'steps' => [[51, 'open'], [50, 'reject', 'الميزانية أقل بكثير من كلفة العمل.']],
    ],
    [
        'customer' => 19, 'type' => 'custom', 'budget' => 200, 'asked' => 35,
        'lines' => [['verse-vase', 2, 'بيت شعر أختاره أنا بدلاً من الخط الموجود.']],
        'steps' => [[34, 'open'], [34, 'quote', 310], [31, 'answer', 'السعر أعلى من ميزانيتي، أؤجل الفكرة حالياً.'], [31, 'close', 'السعر أعلى من ميزانية العميل.']],
    ],
    [
        'customer' => 28, 'type' => 'custom', 'budget' => 350, 'asked' => 39,
        'lines' => [['branch-box', 1, 'بقياس مضاعف.']],
        'steps' => [[38, 'open'], [37, 'quote', 330], [36, 'accept', 330], [29, 'answer', 'أعتذر، سأسافر ولن أستطيع استلامه.'], [29, 'cancel', 'سافر العميل قبل بدء التطعيم.']],
    ],
];
