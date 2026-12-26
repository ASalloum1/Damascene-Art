<?php

/*
 * The demo shop's plan (#420): what it sells, where, who works there and how the past months went.
 * `php artisan demo:build` reads it, so a change here is a change in the shop. The photos are named
 * by their file in the owner's photo folder outside the repository (DEMO_PHOTOS_PATH); no photo is
 * kept here, because the repository is public.
 *
 * To add a product, put its photos in the photo folder and write one entry in `products`: its name, its
 * description, both in English too, its category, its price and its photos, the main one first. Its stock
 * and its past sales follow, and `php artisan demo:check` names a photo or a text that is missing.
 * An entry can also say:
 * - `old_price`: the price before a discount.
 * - `sells`: how often the product is picked at each place, against the other products there.
 * - `ends`: how many pieces are left at each branch today. 0 is sold out.
 */
$wood = "\nيُنظَّف بقطعة قماش ناعمة وجافة، ويُحفظ بعيداً عن الماء والشمس المباشرة.";
$woodEn = "\nClean it with a soft, dry cloth and keep it away from water and direct sun.";
$tray = "\nتُمسح بقطعة قماش جافة ولا تُغسل بالماء.";
$trayEn = "\nWipe it with a dry cloth; do not wash it with water.";

return [
    'categories' => [
        'shell-boxes' => ['name' => 'صناديق صدف', 'name_en' => 'Shell inlay boxes'],
        'mosaic-boxes' => ['name' => 'صناديق موزاييك', 'name_en' => 'Mosaic boxes'],
        'trays' => ['name' => 'صواني صدف', 'name_en' => 'Shell inlay trays'],
        'bags' => ['name' => 'شناتي خشب', 'name_en' => 'Wooden bags'],
        'vases' => ['name' => 'فازات قيشاني', 'name_en' => 'Ceramic vases'],
        'mirrors' => ['name' => 'مرايا', 'name_en' => 'Mirrors'],
    ],

    'products' => [
        'blue-chest' => [
            'name' => 'صندوق مقبّب بالصدف الأزرق', 'name_en' => 'Domed chest in blue shell',
            'category' => 'shell-boxes', 'price' => 215, 'old_price' => 240,
            'details' => 'صندوق مستطيل بغطاء مقبّب وجوانب منتفخة، أرضيته من صدف أبالون الأزرق المائل إلى الأخضر، وعليها أغصان وزهور من الصدف الأبيض والخشب. إطاراته من خشب بني محمرّ، وبطانته قماش مزهّر.'.$wood,
            'details_en' => 'A rectangular chest with a domed lid and rounded sides. Branches and flowers of white shell and wood lie on blue-green abalone shell, framed in reddish brown wood, with a flowered fabric lining.'.$woodEn,
            'photos' => ['homepage-13/hero-window.png', 'homepage-13/detail-threads.png', 'homepage-13/scene-henna.png', 'homepage-13/scene-souq.png', 'products-extra/22-blue-dome-chest-brazier-wide.png'],
            'sells' => ['hamidiyah' => 9, 'salihiyah' => 6, 'bab-sharqi' => 12, 'online' => 14],
        ],
        'amber-chest' => [
            'name' => 'صندوق مقبّب بالصدف والعنبر', 'name_en' => 'Domed chest in shell and amber',
            'category' => 'shell-boxes', 'price' => 230,
            'details' => 'صندوق مستطيل بغطاء مقبّب، أرضيته من مربعات الصدف الأبيض، وعليها أغصان وزهور من خشب بلون العنبر والبني والداكن.'.$wood,
            'details_en' => 'A rectangular chest with a domed lid. Branches and flowers of amber, brown and dark wood lie on squares of white shell.'.$woodEn,
            'photos' => ['products-extra/20-amber-dome-chest-stone.png', 'products-extra/25-amber-dome-chest-open.png', 'products-extra/26-amber-dome-chest-green.png'],
            'sells' => ['hamidiyah' => 5, 'salihiyah' => 4, 'bab-sharqi' => 10, 'online' => 8],
        ],
        'flower-box' => [
            'name' => 'صندوق مربّع بزهور الصدف الأبيض', 'name_en' => 'Square box with white shell flowers',
            'category' => 'shell-boxes', 'price' => 185,
            'details' => 'صندوق مربّع بجوانب منتفخة من خشب بني داكن. على غطائه وردة من الصدف بثماني بتلات، وعلى جوانبه زهور وأغصان من الصدف الأبيض فوق أرضية سوداء.'.$wood,
            'details_en' => 'A square box with rounded sides in dark brown wood. The lid carries an eight-petal shell flower, the sides flowers and branches of white shell on black.'.$woodEn,
            'photos' => ['homepage-13/scene-roses.png', 'homepage-13/detail-hammam.png', 'homepage-13/hero-study.png', 'homepage-13/scene-rooftop.png'],
            'sells' => ['hamidiyah' => 8, 'salihiyah' => 9, 'bab-sharqi' => 7, 'online' => 12],
        ],
        'pearl-star-box' => [
            'name' => 'صندوق بنجوم من الصدف الأبيض', 'name_en' => 'Box with white shell stars',
            'category' => 'shell-boxes', 'price' => 220,
            'details' => 'صندوق بأكتاف مدوّرة وأرجل قصيرة، تغطيه نجوم وأشكال هندسية من الصدف الأبيض اللامع بين خطوط داكنة رفيعة.'.$wood,
            'details_en' => 'A box with rounded shoulders and short legs, covered in stars and geometric shapes of shiny white shell between fine dark lines.'.$woodEn,
            'photos' => [['file' => 'products-extra/02-pearl-star-box-wide.png', 'square' => 'right'], 'products-extra/02-pearl-star-box-wide.png'],
            'sells' => ['hamidiyah' => 4, 'salihiyah' => 4, 'bab-sharqi' => 8, 'online' => 7],
        ],
        'abalone-star-box' => [
            'name' => 'صندوق بنجوم من صدف أبالون', 'name_en' => 'Box with abalone shell stars',
            'category' => 'shell-boxes', 'price' => 210,
            'details' => 'صندوق بأكتاف مدوّرة وأرجل قصيرة، تغطيه نجوم متداخلة من صدف أبالون بألوان بين الأزرق والأخضر.'.$wood,
            'details_en' => 'A box with rounded shoulders and short legs, covered in interlaced stars of abalone shell between blue and green.'.$woodEn,
            'photos' => [['file' => 'products-extra/01-abalone-star-box-wide.png', 'square' => 'left'], 'products-extra/01-abalone-star-box-wide.png'],
            'sells' => ['hamidiyah' => 4, 'salihiyah' => 3, 'bab-sharqi' => 8, 'online' => 7],
        ],
        'branch-box' => [
            'name' => 'صندوق بأغصان الصدف الأبيض', 'name_en' => 'Box with white shell branches',
            'category' => 'shell-boxes', 'price' => 190,
            'details' => 'صندوق مربّع من خشب بني داكن، على غطائه وردة وحولها أغصان ملتفّة وزهور من الصدف الأبيض فوق أرضية محفورة.'.$wood,
            'details_en' => 'A square box in dark brown wood. The lid carries a flower among curling branches and blossoms of white shell on a carved ground.'.$woodEn,
            'photos' => ['products-extra/10-pearl-scroll-box.png'],
            'sells' => ['hamidiyah' => 6, 'salihiyah' => 7, 'bab-sharqi' => 6, 'online' => 6],
        ],
        'petal-box' => [
            'name' => 'صندوق محفور ببتلات من الصدف', 'name_en' => 'Carved box with shell petals',
            'category' => 'shell-boxes', 'price' => 160,
            'details' => 'صندوق من خشب بني داكن تغطيه أغصان محفورة، وعلى غطائه وردة من الصدف حولها بتلات بيضاء.'.$wood,
            'details_en' => 'A box in dark brown wood covered in carved branches, with a shell flower and white petals on the lid.'.$woodEn,
            'photos' => [['file' => 'products-extra/03-carved-tulip-box-wide.png', 'square' => 'left'], 'products-extra/03-carved-tulip-box-wide.png'],
            'sells' => ['hamidiyah' => 8, 'salihiyah' => 8, 'bab-sharqi' => 5, 'online' => 6],
        ],
        'star-circle-box' => [
            'name' => 'صندوق بنجمة ودوائر من الصدف', 'name_en' => 'Box with a star and circles in shell',
            'category' => 'shell-boxes', 'price' => 150,
            'details' => 'صندوق مربّع من خشب بني داكن، على غطائه نجمة داخل دائرة وحولها زهور من الصدف، وعلى جوانبه أغصان ملتفّة.'.$wood,
            'details_en' => 'A square box in dark brown wood. The lid carries a star in a circle with shell flowers around it, the sides curling branches.'.$woodEn,
            'photos' => ['products-extra/16-star-medallion-box-baby.png'],
            'sells' => ['hamidiyah' => 7, 'salihiyah' => 8, 'bab-sharqi' => 4, 'online' => 6], 'ends' => 0,
        ],
        'jewellery-box' => [
            'name' => 'علبة مجوهرات بأغصان الصدف', 'name_en' => 'Jewellery box with shell branches',
            'category' => 'shell-boxes', 'price' => 120,
            'details' => 'علبة مستطيلة منخفضة من خشب بلون العسل، على غطائها وردة حولها ثماني زهور من الصدف الأبيض، وعلى جوانبها أغصان وزهور توليب.'.$wood,
            'details_en' => 'A low rectangular box in honey-coloured wood. The lid carries a flower ringed by eight white shell blossoms, the sides branches and tulips.'.$woodEn,
            'photos' => ['products-extra/24-vine-jewellery-box-gift.png'],
            'sells' => ['hamidiyah' => 14, 'salihiyah' => 13, 'bab-sharqi' => 5, 'online' => 13],
        ],
        'octagon-box' => [
            'name' => 'صندوق موزاييك مثمّن', 'name_en' => 'Octagonal mosaic box',
            'category' => 'mosaic-boxes', 'price' => 140,
            'details' => 'صندوق بثمانية أضلاع يغطيه الموزاييك: نجمة كبيرة على الغطاء من قطع صغيرة ملوّنة، وأشرطة هندسية على الجوانب.'.$wood,
            'details_en' => 'An eight-sided box covered in mosaic: a large star of small coloured pieces on the lid and geometric bands on the sides.'.$woodEn,
            'photos' => ['products-extra/09-mosaic-octagon-box.png'],
            'sells' => ['hamidiyah' => 12, 'salihiyah' => 8, 'bab-sharqi' => 6, 'online' => 9],
        ],
        'backgammon' => [
            'name' => 'صندوق طاولة زهر مطعّم بالصدف', 'name_en' => 'Backgammon box with shell inlay',
            'category' => 'mosaic-boxes', 'price' => 260,
            'details' => 'صندوق لعب من الخشب، على وجهه رقعة مربعات من صدف أبالون والصدف الأبيض، وحولها أغصان وزهور من الصدف، وعلى حافته شريط من القطع الصغيرة.'.$wood,
            'details_en' => 'A wooden game box. Its face is a board of abalone and white shell squares, with shell branches and flowers around it and a band of small pieces along the edge.'.$woodEn,
            'photos' => ['products-extra/11-abalone-backgammon.png'],
            'sells' => ['hamidiyah' => 5, 'salihiyah' => 3, 'bab-sharqi' => 9, 'online' => 5], 'ends' => 1,
        ],
        'wavy-tray' => [
            'name' => 'صينية مثمّنة محفورة ومطعّمة بالصدف', 'name_en' => 'Carved octagonal tray with shell inlay',
            'category' => 'trays', 'price' => 82, 'old_price' => 95,
            'details' => 'صينية تقديم من الخشب بثمانية أضلاع وحافة متموّجة، في وسطها زخرفة نباتية محفورة وبتلات من الصدف. في كل طرف قصير منها فتحة للحمل.'.$tray,
            'details_en' => 'A wooden serving tray with eight sides and a wavy edge, carved leaves and shell petals in the middle, and a handle opening at each short end.'.$trayEn,
            'photos' => ['homepage-13/scene-courtyard.png', 'homepage-13/scene-hospitality-a1.png', 'homepage-13/scene-stone-tray.png'],
            'sells' => ['hamidiyah' => 18, 'salihiyah' => 14, 'bab-sharqi' => 6, 'online' => 15],
        ],
        'oval-tray' => [
            'name' => 'صينية بيضوية مزخرفة', 'name_en' => 'Decorated oval tray',
            'category' => 'trays', 'price' => 110,
            'details' => 'صينية تقديم بيضوية من الخشب بحافة مرفوعة داكنة، في وسطها زخرفة نباتية يحيط بها شريط مطعّم.'.$tray,
            'details_en' => 'An oval wooden serving tray with a dark raised rim and leaf decoration in the middle, ringed by an inlaid band.'.$trayEn,
            'photos' => [['file' => 'products-extra/14-oval-tray-orchard-wide.png', 'square' => 'right'], 'products-extra/13-oval-tray-open-door-wide.png', 'products-extra/14-oval-tray-orchard-wide.png', 'products-extra/15-oval-tray-oud-night-wide.png'],
            'sells' => ['hamidiyah' => 12, 'salihiyah' => 12, 'bab-sharqi' => 6, 'online' => 10],
        ],
        'vine-tray' => [
            'name' => 'صينية محفورة بأغصان ملتفّة', 'name_en' => 'Tray carved with curling branches',
            'category' => 'trays', 'price' => 98,
            'details' => 'صينية تقديم من الخشب بثمانية أضلاع وحافة مستقيمة، تملأ وجهها وجوانبها أغصان محفورة، وبينها بتلات من الصدف الأبيض ووردة في الوسط.'.$tray,
            'details_en' => 'A wooden serving tray with eight sides and a straight edge. Carved branches fill its face and sides, with white shell petals among them and a flower in the middle.'.$trayEn,
            'photos' => ['products-extra/06-carved-octagon-tray.png'],
            'sells' => ['hamidiyah' => 10, 'salihiyah' => 9, 'bab-sharqi' => 4, 'online' => 8],
        ],
        'star-clutch' => [
            'name' => 'شنتة خشب بأربع نجوم من الصدف', 'name_en' => 'Wooden clutch with four shell stars',
            'category' => 'bags', 'price' => 175,
            'details' => 'شنتة يد صلبة من الخشب بزوايا مدوّرة. على وجهها أربع نجوم ثمانية من الصدف والخشب الخمري فوق أرضية من صدف أبالون، ولها كرتان خشبيتان للإغلاق. بطانتها قماش منقوش بلون كريمي.'.$wood,
            'details_en' => 'A hard wooden clutch with rounded corners. Four eight-point stars of shell and wine-coloured wood lie on abalone shell; two wooden balls close it, and the lining is a cream patterned fabric.'.$woodEn,
            'photos' => ['products-extra/23-star-clutch-gift.png', 'products-extra/21-star-clutch-evening.png'],
            'sells' => ['hamidiyah' => 6, 'salihiyah' => 12, 'bab-sharqi' => 6, 'online' => 12],
        ],
        'handle-bag' => [
            'name' => 'شنتة خشب بمقبض من الصدف', 'name_en' => 'Wooden bag with a shell handle',
            'category' => 'bags', 'price' => 195,
            'details' => 'شنتة يد صلبة من خشب بني داكن، على وجهها نجوم صغيرة من الصدف، ولها مقبض أسطواني مكسوّ بالصدف.'.$wood,
            'details_en' => 'A hard handbag in dark brown wood with small shell stars on its face and a round handle covered in shell.'.$woodEn,
            'photos' => ['products-extra/07-pearl-handle-bag.png'],
            'sells' => ['hamidiyah' => 3, 'salihiyah' => 9, 'bab-sharqi' => 4, 'online' => 7],
        ],
        'verse-vase' => [
            'name' => 'فازة قيشاني بخط عربي', 'name_en' => 'Ceramic vase with Arabic calligraphy',
            'category' => 'vases', 'price' => 130,
            'details' => 'فازة من القيشاني المزجّج، يلفّها الخط العربي الأزرق بين شريطين من الزهور.',
            'details_en' => 'A glazed ceramic vase with blue Arabic calligraphy around it between two bands of flowers.',
            'photos' => ['homepage-13/IMG_0382.jpg'],
            'sells' => ['hamidiyah' => 11, 'salihiyah' => 6, 'bab-sharqi' => 7, 'online' => 6],
        ],
        'crown-vase' => [
            'name' => 'فازة قيشاني بحافة مسننة', 'name_en' => 'Ceramic vase with a pointed rim',
            'category' => 'vases', 'price' => 88,
            'details' => 'فازة من القيشاني المزجّج، عليها زهور زرقاء وطيور، وحافتها على شكل تاج.',
            'details_en' => 'A glazed ceramic vase with blue flowers and birds, and a rim shaped like a crown.',
            'photos' => ['homepage-13/IMG_0389.jpg'],
            'sells' => ['hamidiyah' => 13, 'salihiyah' => 7, 'bab-sharqi' => 5, 'online' => 6],
        ],
        'hand-mirror' => [
            'name' => 'مرآة يد مطعّمة بالصدف', 'name_en' => 'Hand mirror with shell inlay',
            'category' => 'mirrors', 'price' => 75,
            'details' => 'مرآة يد بإطار ومقبض من خشب بني داكن بحافة مزخرفة، عليهما زهور وبتلات من الصدف الأبيض.'.$wood,
            'details_en' => 'A hand mirror with a frame and handle of dark brown wood and a shaped edge, inlaid with flowers and petals of white shell.'.$woodEn,
            'photos' => ['products-extra/08-hand-mirror.png'],
            'sells' => ['hamidiyah' => 15, 'salihiyah' => 15, 'bab-sharqi' => 4, 'online' => 14],
        ],
    ],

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
    'units_per_sale' => 1.25,
];
