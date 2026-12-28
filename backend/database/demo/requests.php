<?php

/*
 * The custom orders and wholesale requests of the demo shop (#420): who asked, for what, and what
 * followed on which day. Together they fill the year and stand at every stage a request can have. Every
 * name is invented.
 *
 * `customer` is a place in database/demo/customers.php. In `steps`, the first figure is how many days ago it
 * happened. `in_days` is the delivery date the customer wanted, counted from the shop's last day.
 * open: the admin reads it. say and answer: the admin and the customer write. quote: the admin sends a
 * price. accept, reject, close, ship, deliver, cancel: the decision and what comes after it.
 * `:name` is the first name of the customer.
 */
return [
    // Delivered.
    [
        'customer' => 0, 'type' => 'custom', 'budget' => 300, 'asked' => 74,
        'lines' => [['jewellery-box', 1, 'أريدها أكبر من الموجودة، 30 سم، مع حفر اسم «:name» على الغطاء من الداخل.']],
        'steps' => [
            [73, 'open'], [73, 'say', 'أهلاً :name، نستطيع عملها بطول 30 سم. بأي خط نحفر الاسم، الديواني أم الكوفي؟'],
            [72, 'answer', 'الديواني لو سمحت.'], [71, 'quote', 260], [70, 'answer', 'يناسبني السعر، شكراً.'], [69, 'accept', 260], [48, 'ship'], [46, 'deliver', 260],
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
        'lines' => [['hand-mirror', 25, 'هدايا لموظفات الشركة.']],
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
    // Earlier in the year, all of them over.
    [
        'customer' => 10, 'type' => 'custom', 'budget' => 250, 'asked' => 352,
        'lines' => [['pearl-star-box', 1, 'هدية لعروسين، مع حفر حرفي س و ع على الغطاء من الداخل.']],
        'steps' => [[351, 'open'], [350, 'quote', 245], [350, 'answer', 'يناسبني، والعرس في آخر الشهر.'], [349, 'accept', 245], [334, 'ship'], [332, 'deliver', 245]],
    ],
    [
        'customer' => 11, 'type' => 'wholesale', 'budget' => 1400, 'budget_basis' => 'total', 'asked' => 344,
        'organization' => ['مكتب سنابل للسياحة', 'company'], 'phone' => '0999000111', 'city' => 'حماة', 'in_days' => -310, 'customizations' => ['logo', 'card'],
        'lines' => [['pocket-mirror-star', 30, 'هدايا للمجموعات السياحية.'], ['script-cup', 20, null]],
        'steps' => [[343, 'open'], [342, 'say', 'أهلاً بكم. نستطيع طباعة شعار المكتب على العلبة، هل يناسبكم ذلك؟'], [341, 'answer', 'نعم، على العلبة أفضل.'], [340, 'quote', 1190], [338, 'accept', 1190], [316, 'ship'], [314, 'deliver', 1190]],
    ],
    [
        'customer' => 12, 'type' => 'custom', 'budget' => 60, 'asked' => 330,
        'lines' => [['backgammon', 1, 'نسخة كبيرة للحديقة، متر ونصف بمتر ونصف.']],
        'steps' => [[329, 'open'], [328, 'reject', 'لا نعمل قطعاً تبقى في الخارج، فالصدف لا يتحمل المطر والشمس.']],
    ],
    [
        'customer' => 13, 'type' => 'wholesale', 'budget' => 85, 'budget_basis' => 'unit', 'asked' => 318,
        'organization' => ['معرض جبل العرب للحرف', 'retailer'], 'phone' => '0999000113', 'city' => 'السويداء', 'customizations' => [],
        'lines' => [['octagon-box', 8, null], ['verse-vase', 8, null], ['hand-mirror', 12, null]],
        'steps' => [[317, 'open'], [316, 'quote', 2640], [313, 'answer', 'السعر مناسب، ونريدها خلال شهر.'], [313, 'accept', 2640], [292, 'ship'], [289, 'deliver', 2640]],
    ],
    [
        'customer' => 16, 'type' => 'custom', 'budget' => 200, 'asked' => 304,
        'lines' => [['love-vase', 1, 'بكلمة «أمي» بدلاً من «حب».']],
        'steps' => [[303, 'open'], [303, 'quote', 95], [302, 'accept', 95], [287, 'ship'], [286, 'deliver', 95]],
    ],
    [
        'customer' => 18, 'type' => 'custom', 'budget' => 900, 'asked' => 291,
        'lines' => [['rose-table', 1, 'بقطر 90 سم، ومع شحن إلى دبي.']],
        'steps' => [[290, 'open'], [289, 'say', 'نستطيع عملها بهذا القطر. الشحن إلى دبي يحتاج صندوقاً خشبياً، وكلفته نحو $140.'], [287, 'answer', 'كلفة الشحن عالية عليّ، سآخذها حين أزور دمشق.'], [286, 'close', 'أجّلت العميلة الطلب إلى زيارتها القادمة.']],
    ],
    [
        'customer' => 23, 'type' => 'wholesale', 'budget' => 2000, 'budget_basis' => 'total', 'asked' => 276,
        'organization' => ['مدرسة رياض الشام', 'public'], 'phone' => '0999000123', 'city' => 'دمشق', 'in_days' => -240, 'customizations' => ['card'],
        'lines' => [['jewellery-box', 12, 'تكريم المعلمات في نهاية العام.']],
        'steps' => [[275, 'open'], [274, 'quote', 1290], [272, 'answer', 'وافقت الإدارة.'], [272, 'accept', 1290], [249, 'ship'], [248, 'deliver', 1290]],
    ],
    [
        'customer' => 25, 'type' => 'custom', 'budget' => 160, 'asked' => 258,
        'lines' => [['branch-box', 1, 'بارتفاع مضاعف، ليتسع للرسائل القديمة.']],
        'steps' => [[257, 'open'], [256, 'quote', 265], [254, 'answer', 'فوق ما خططت له. شكراً لوقتكم.'], [254, 'close', 'السعر أعلى من ميزانية العميل.']],
    ],
    [
        'customer' => 29, 'type' => 'custom', 'budget' => 600, 'asked' => 243,
        'lines' => [['backgammon', 1, 'بقياس أكبر، مع درج جانبي للأحجار.']],
        'steps' => [[242, 'open'], [241, 'say', 'فكرة ممتازة. هل تريد أحجار الشطرنج في الدرج أيضاً؟'], [240, 'answer', 'لا، أحجار الزهر وحدها تكفي.'], [239, 'quote', 420], [238, 'accept', 420], [211, 'ship'], [208, 'deliver', 420]],
    ],
    [
        'customer' => 32, 'type' => 'wholesale', 'budget' => null, 'asked' => 226,
        'organization' => ['صالة ليالي الياسمين للأفراح', 'other'], 'phone' => '0999000132', 'city' => 'دمشق', 'in_days' => -190, 'customizations' => ['gift_wrap', 'other'],
        'notes' => 'نريد شريطة بيضاء على كل علبة.',
        'lines' => [['pocket-mirror-flower', 40, 'توزيعات عرس.']],
        'steps' => [[225, 'open'], [224, 'quote', 1080], [223, 'answer', 'ممتاز، ابدؤوا.'], [223, 'accept', 1080], [198, 'ship'], [197, 'deliver', 1080]],
    ],
    [
        'customer' => 36, 'type' => 'custom', 'budget' => 300, 'asked' => 214,
        'lines' => [[null, 1, 'صليب خشبي صغير مطعّم بالصدف، بارتفاع 30 سم.']],
        'steps' => [[213, 'open'], [212, 'say', 'نعم نعمله. هل تفضلون الصدف الأبيض أم الأبالون؟'], [211, 'answer', 'الأبيض من فضلكم.'], [210, 'quote', 130], [209, 'accept', 130], [195, 'ship'], [194, 'deliver', 130]],
    ],
    [
        'customer' => 37, 'type' => 'wholesale', 'budget' => 300, 'budget_basis' => 'total', 'asked' => 201,
        'organization' => ['بقالية السهل', 'retailer'], 'phone' => '0999000137', 'city' => 'درعا', 'customizations' => [],
        'lines' => [['wavy-tray', 25, null]],
        'steps' => [[200, 'open'], [199, 'reject', 'الميزانية لا تغطي ربع كلفة الكمية المطلوبة.']],
    ],
    [
        'customer' => 0, 'type' => 'custom', 'budget' => 120, 'asked' => 186,
        'lines' => [['script-cup', 6, 'ستة فناجين بأسماء أفراد العائلة.']],
        'steps' => [[185, 'open'], [185, 'say', 'أهلاً :name، تلزمنا الأسماء الستة قبل أن نبدأ.'], [183, 'answer', 'سأؤجل الفكرة حالياً، قررنا السفر هذا الشهر.'], [182, 'close', 'تأجّل الطلب بسبب السفر.']],
    ],
    [
        'customer' => 40, 'type' => 'custom', 'budget' => 500, 'asked' => 172,
        'lines' => [['handle-bag', 1, 'بحجم أكبر يتسع لجهاز لوحي.']],
        'steps' => [[171, 'open'], [170, 'quote', 310], [168, 'answer', 'رائع، أستلمها في دمشق حين آتي في الصيف.'], [168, 'accept', 310], [149, 'ship'], [146, 'deliver', 310]],
    ],
    [
        'customer' => 43, 'type' => 'wholesale', 'budget' => 3500, 'budget_basis' => 'total', 'asked' => 163,
        'organization' => ['فندق بيت الوالي', 'hotel'], 'phone' => '0999000143', 'city' => 'دمشق', 'in_days' => -115, 'customizations' => ['logo'],
        'lines' => [['lattice-tray', 24, 'لتقديم القهوة في الغرف.'], ['brass-pot', 12, null]],
        'steps' => [[162, 'open'], [161, 'say', 'هل تكفيكم الكمية على دفعتين، نصفها بعد أسبوعين؟'], [160, 'answer', 'نعم، هذا يناسبنا.'], [158, 'quote', 2740], [157, 'accept', 2740], [129, 'ship'], [127, 'deliver', 2740]],
    ],
    [
        'customer' => 44, 'type' => 'custom', 'budget' => 220, 'asked' => 148,
        'lines' => [['hand-mirror', 3, 'بثلاثة أحرف مختلفة: ر، س، ن.']],
        'steps' => [[147, 'open'], [147, 'quote', 255], [146, 'accept', 255], [139, 'answer', 'أعتذر منكم، ألغي الطلب لظرف عائلي.'], [138, 'cancel', 'ألغت العميلة الطلب قبل بدء الحفر.']],
    ],
    [
        'customer' => 47, 'type' => 'wholesale', 'budget' => 40, 'budget_basis' => 'unit', 'asked' => 133,
        'organization' => ['شاليهات الرمل الذهبي', 'hotel'], 'phone' => '0999000147', 'city' => 'طرطوس', 'in_days' => -100, 'customizations' => ['logo'],
        'lines' => [['pocket-mirror-tulip', 35, 'هدية ترحيب للنزلاء.']],
        'steps' => [[132, 'open'], [131, 'quote', 910], [128, 'answer', 'انتهى موسمنا قبل أن نقرر، نعود إليكم في الربيع.'], [128, 'close', 'انتهى الموسم السياحي قبل القرار.']],
    ],
    [
        'customer' => 49, 'type' => 'custom', 'budget' => 800, 'asked' => 121,
        'lines' => [['star-table', 1, 'بارتفاع أقل، 40 سم، لجلسة أرضية.']],
        'steps' => [[120, 'open'], [119, 'quote', 430], [118, 'answer', 'تمام، متى تكون جاهزة؟'], [117, 'say', 'بعد خمسة أسابيع، ونتصل بك قبل التسليم.'], [117, 'accept', 430], [82, 'ship'], [81, 'deliver', 430]],
    ],
    [
        'customer' => 55, 'type' => 'wholesale', 'budget' => 1800, 'budget_basis' => 'total', 'asked' => 108,
        'organization' => ['شركة مدار للبرمجيات', 'company'], 'phone' => '0999000155', 'city' => 'دمشق', 'in_days' => -80, 'customizations' => ['logo', 'gift_wrap', 'card'],
        'lines' => [['twin-star-box', 14, 'للأقلام، هدية ذكرى تأسيس الشركة.']],
        'steps' => [[107, 'open'], [106, 'quote', 1720], [104, 'answer', 'وافقنا، والشعار أرسلناه إلى بريد المتجر.'], [104, 'accept', 1720], [86, 'ship'], [85, 'deliver', 1720]],
    ],
    [
        'customer' => 58, 'type' => 'custom', 'budget' => 150, 'asked' => 95,
        'lines' => [['jewellery-box', 1, 'بصندوق موسيقي في الداخل.']],
        'steps' => [[94, 'open'], [93, 'reject', 'لا نركّب آلات موسيقية، ولا نجد من يصلحها إن تعطلت.']],
    ],
    [
        'customer' => 60, 'type' => 'custom', 'budget' => 260, 'asked' => 66,
        'lines' => [['mosaic-chest', 1, 'بقفل ومفتاح نحاسيين، وبطانة خضراء.']],
        'steps' => [[65, 'open'], [64, 'quote', 215], [63, 'answer', 'جميل، موافقة.'], [63, 'accept', 215], [31, 'ship'], [29, 'deliver', 215]],
    ],
    [
        'customer' => 61, 'type' => 'wholesale', 'budget' => 1200, 'budget_basis' => 'total', 'asked' => 58,
        'organization' => ['مطعم ليوان حمص', 'restaurant'], 'phone' => '0999000161', 'city' => 'حمص', 'in_days' => -10, 'customizations' => ['logo'],
        'lines' => [['script-cup', 48, 'باسم المطعم.']],
        'steps' => [[57, 'open'], [56, 'quote', 1100], [54, 'accept', 1100], [47, 'answer', 'نعتذر، تأجّل افتتاح المطعم إلى العام القادم.'], [46, 'cancel', 'تأجّل افتتاح المطعم.']],
    ],
    // Of the last weeks, at every stage.
    [
        'customer' => 63, 'type' => 'custom', 'budget' => 400, 'asked' => 43,
        'lines' => [['blue-chest', 1, 'بأرجل أعلى قليلاً، وبطانة نبيذية.']],
        'steps' => [[42, 'open'], [41, 'quote', 285], [40, 'answer', 'اتفقنا.'], [40, 'accept', 285], [5, 'ship'], [0, 'deliver', 285]],
    ],
    [
        'customer' => 65, 'type' => 'wholesale', 'budget' => 2200, 'budget_basis' => 'total', 'asked' => 37,
        'organization' => ['مركز سند للتدريب', 'other'], 'phone' => '0999000165', 'city' => 'دمشق', 'in_days' => 6, 'customizations' => ['logo', 'card'],
        'lines' => [['hand-mirror', 16, null], ['octagon-box', 8, null]],
        'steps' => [[36, 'open'], [35, 'quote', 2060], [33, 'accept', 2060], [1, 'ship']],
    ],
    [
        'customer' => 68, 'type' => 'custom', 'budget' => 350, 'asked' => 24,
        'lines' => [['star-clutch', 1, 'بالنقش نفسه على خشب الورد الفاتح.']],
        'steps' => [[23, 'open'], [22, 'say', 'خشب الورد متوفر، ويزيد السعر قليلاً. هل نرسل لك صورة عيّنة؟'], [21, 'answer', 'نعم لو سمحتم.'], [20, 'quote', 225], [18, 'accept', 225]],
    ],
    [
        'customer' => 72, 'type' => 'custom', 'budget' => 130, 'asked' => 11,
        'lines' => [['letter-keychain', 8, 'بأول حرف من أسماء ثمانية أشخاص.']],
        'steps' => [[10, 'open'], [9, 'quote', 148]],
    ],
    [
        'customer' => 75, 'type' => 'wholesale', 'budget' => 70, 'budget_basis' => 'unit', 'asked' => 7,
        'organization' => ['غاليري ظلال', 'retailer'], 'phone' => '0999000175', 'city' => 'دمشق', 'customizations' => ['card'],
        'lines' => [['crown-vase', 10, null], ['love-vase', 10, null]],
        'steps' => [[6, 'open'], [5, 'say', 'هل تناسبكم الألوان الموجودة أم تريدون لوناً محدداً؟'], [1, 'answer', 'الأزرق فقط، وننتظر سعركم.']],
    ],
    [
        'customer' => 77, 'type' => 'custom', 'budget' => 500, 'asked' => 6,
        'lines' => [[null, 1, 'كرسي قهوة منخفض مطعّم بالموزاييك.']],
        'steps' => [[5, 'open'], [2, 'say', 'نستطيع عمله. ما الارتفاع الذي تريده؟']],
    ],
    [
        'customer' => 81, 'type' => 'wholesale', 'budget' => 900, 'budget_basis' => 'total', 'asked' => 3,
        'organization' => ['جمعية خطوة الطلابية', 'public'], 'phone' => '0999000181', 'city' => 'دمشق', 'in_days' => 40, 'customizations' => ['logo'],
        'lines' => [['pocket-mirror-star', 25, 'لحفل التخرج.']],
        'steps' => [[0, 'open']],
    ],
    [
        'customer' => 86, 'type' => 'custom', 'budget' => 210, 'asked' => 0,
        'lines' => [['leaf-box', 1, 'مع حفر تاريخ زواجنا على الورقة.']],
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
        'steps' => [[38, 'open'], [37, 'quote', 330], [36, 'accept', 330], [29, 'answer', 'أعتذر، سأسافر ولن أستطيع استلامه.'], [29, 'cancel', 'سافرت العميلة قبل بدء التطعيم.']],
    ],
];
