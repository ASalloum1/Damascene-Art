<?php

/*
 * What the branches of the demo shop asked the admin to change in the catalogue, and the new products
 * they proposed beside those that came to the shop (#420; those are in the waves of shop.php).
 * The keys are those of products.php, and the days are counted back from the last one.
 */
return [
    /*
     * The product began as `was` says. The branch asked for the card it has today, or for `asked`, and
     * the admin gave it the card it has today.
     */
    'agreed' => [
        ['product' => 'octagon-box', 'by' => 'hamidiyah', 'days_ago' => 331, 'was' => ['price' => 125]],
        ['product' => 'script-cup', 'by' => 'salihiyah', 'days_ago' => 296, 'was' => ['price' => 22]],
        ['product' => 'verse-vase', 'by' => 'bab-sharqi', 'days_ago' => 261, 'was' => ['price' => 145], 'asked' => ['price' => 120]],
        ['product' => 'handle-bag', 'by' => 'salihiyah', 'days_ago' => 233, 'was' => ['price' => 180]],
        ['product' => 'pocket-mirror-star', 'by' => 'hamidiyah', 'days_ago' => 197, 'was' => ['price' => 25], 'asked' => ['price' => 32]],
        ['product' => 'lattice-tray', 'by' => 'hamidiyah', 'days_ago' => 164, 'was' => ['price' => 85]],
        ['product' => 'abalone-star-box', 'by' => 'bab-sharqi', 'days_ago' => 126, 'was' => ['price' => 195]],
        ['product' => 'brass-pot', 'by' => 'salihiyah', 'days_ago' => 83, 'was' => ['price' => 60]],
        ['product' => 'love-vase', 'by' => 'bab-sharqi', 'days_ago' => 52, 'was' => ['price' => 78]],
    ],

    'refused' => [
        ['product' => 'blue-chest', 'by' => 'bab-sharqi', 'days_ago' => 281, 'asked' => ['price' => 190], 'reason' => 'الصدف الأزرق نادر، ولا نبيع هذا الصندوق بأقل من سعره.'],
        ['product' => 'rose-table', 'by' => 'bab-sharqi', 'days_ago' => 209, 'asked' => ['price' => 390], 'reason' => 'اعرضوا على العميل حسماً على الفاتورة، والسعر يبقى كما هو.'],
        ['product' => 'jewellery-box', 'by' => 'salihiyah', 'days_ago' => 142, 'asked' => ['price' => 135], 'reason' => 'هذه أكثر علبة مبيعاً عندنا، ولا نريد رفع سعرها قبل الموسم.'],
        ['product' => 'octagon-box', 'by' => 'hamidiyah', 'days_ago' => 36, 'asked' => ['price' => 125], 'reason' => 'السعر الحالي يغطي كلفة الورشة فقط، نبقيه كما هو.'],
    ],

    'waiting' => [
        ['product' => 'handle-bag', 'by' => 'salihiyah', 'days_ago' => 1, 'asked' => ['price' => 205]],
    ],

    /*
     * New cards that never became one: refused, or the same as a product we have. The last one waits. Each
     * shows the approved photos of products of the shop, by their keys.
     */
    'new' => [
        [
            'by' => 'salihiyah', 'days_ago' => 188, 'name' => 'طقم 6 فناجين قيشاني', 'price' => 110, 'category' => 'cups', 'pieces' => 4, 'photos_of' => ['script-cup'],
            'details' => "ستة فناجين قيشاني بكتابة عربية في علبة واحدة.\nتُغسل باليد بماء فاتر.",
            'refused' => 'نبيع الفنجان مفرداً حتى تصل علب تناسب الطقم.',
        ],
        [
            'by' => 'bab-sharqi', 'days_ago' => 107, 'name' => 'مزهرية زرقاء بعنق قصير', 'price' => 95, 'category' => 'vases', 'pieces' => 3, 'photos_of' => ['blue-flower-vase'],
            'details' => "مزهرية قيشاني بزهور زرقاء على أرضية بيضاء.\nتُمسح بقطعة رطبة.",
            'same_as' => 'blue-flower-vase',
        ],
        [
            'by' => 'hamidiyah', 'days_ago' => 58, 'name' => 'شنتة خشب للأطفال', 'price' => 90, 'category' => 'bags', 'pieces' => 5, 'photos_of' => ['star-clutch'],
            'details' => "شنتة خشب صغيرة بنجوم من الصدف.\nتُنظَّف بقطعة قماش ناعمة وجافة.",
            'refused' => 'الحزام المعدني لا يناسب الأطفال، ولا نضيفها إلى الكتالوج.',
        ],
        [
            'by' => 'hamidiyah', 'days_ago' => 1, 'name' => 'طقم مرآتي جيب بالصدف', 'price' => 52, 'category' => 'mirrors', 'pieces' => 6, 'photos_of' => ['pocket-mirror-flower', 'pocket-mirror-tulip'],
            'details' => "مرآتا جيب مطعّمتان بالصدف في علبة هدية واحدة: وردة وأهلّة، وزهرة توليب.\nتُنظَّف كل مرآة بقطعة قماش ناعمة وجافة.",
        ],
    ],
];
