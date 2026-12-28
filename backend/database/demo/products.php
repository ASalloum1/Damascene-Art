<?php

/*
 * The products of the demo shop (#420). The photos are named by their file in the owner's photo folder
 * outside the repository (DEMO_PHOTOS_PATH); no photo is kept here, because the repository is public.
 *
 * To add a product, put its photos in the photo folder and write one entry here: its name, its
 * description, both in English too, its category, its price and its photos, the main one first. Its stock
 * and its past sales follow, and `php artisan demo:check` names a photo or a text that is missing.
 * The shop shows the newest product first, and this is the order in which they were added: the small
 * things come first here and the boxes last, so that the boxes open the shop. The `waves` of shop.php say
 * which of them came later in the year.
 * An entry can also say:
 * - `old_price`: the price before a discount.
 * - `sells`: how often the product is picked at each place, against the other products there. A branch
 *   with 0 does not have it.
 * - `ends`: how many pieces are left at each branch today. 0 is sold out.
 */
$wood = "\nيُنظَّف بقطعة قماش ناعمة وجافة، ويُحفظ بعيداً عن الماء والشمس المباشرة.";
$woodEn = "\nClean it with a soft, dry cloth and keep it away from water and direct sun.";
$tray = "\nتُمسح بقطعة قماش جافة ولا تُغسل بالماء.";
$trayEn = "\nWipe it with a dry cloth; do not wash it with water.";
$table = "\nتُمسح بقطعة قماش ناعمة وجافة، ويوضع واقٍ تحت الأكواب الساخنة.";
$tableEn = "\nWipe it with a soft, dry cloth, and put a coaster under hot cups.";
$cup = "\nيُغسل باليد وبإسفنجة ناعمة.";
$cupEn = "\nWash it by hand with a soft sponge.";
$brass = "\nتُلمَّع بقطعة قماش ناعمة، وتُجفَّف جيداً بعد الغسل.";
$brassEn = "\nPolish it with a soft cloth, and dry it well after washing.";
$small = "\nتُمسح بقطعة قماش ناعمة وجافة، وتُبعد عن الماء والعطور.";
$smallEn = "\nWipe it with a soft, dry cloth and keep it away from water and perfume.";

$at = fn (int $hamidiyah, int $salihiyah, int $babSharqi, int $online): array => [
    'hamidiyah' => $hamidiyah, 'salihiyah' => $salihiyah, 'bab-sharqi' => $babSharqi, 'online' => $online,
];

return [
    // Keychains and small gifts
    'hamsa-bracelet' => [
        'name' => 'إسوارة كف مع خاتم', 'name_en' => 'Hand-shaped bracelet with a ring',
        'category' => 'keychains', 'price' => 24, 'sells' => $at(8, 9, 2, 7),
        'details' => 'إسوارة من الخشب والصدف الأبيض على شكل كف، تصلها سلسلة من الخرز بخاتم للإصبع.'.$small,
        'details_en' => 'A bracelet of wood and white shell in the shape of a hand, joined by a string of beads to a finger ring.'.$smallEn,
        'photos' => ['shop-2026-12-26/keychains/hamsa-bracelet-1.jpg'],
    ],
    'jasmine-keychain' => [
        'name' => 'بورتيكليه ياسمينة', 'name_en' => 'Jasmine keychain',
        'category' => 'keychains', 'price' => 14, 'sells' => $at(16, 10, 5, 9),
        'details' => 'بورتيكليه بياسمينة من الصدف الأبيض بقلب أصفر وإطار من الخشب، معلّقة بخرز خشبي.'.$small,
        'details_en' => 'A keychain with a white shell jasmine flower, a yellow heart and a wooden outline, on wooden beads.'.$smallEn,
        'photos' => ['shop-2026-12-26/keychains/jasmine-keychain-1.jpg'],
    ],
    'hamsa-keychain' => [
        'name' => 'بورتيكليه كف', 'name_en' => 'Hand keychain',
        'category' => 'keychains', 'price' => 14, 'sells' => $at(14, 8, 4, 7),
        'details' => 'بورتيكليه على شكل كف من الخشب، في وسطه عين وبتلات من الصدف، معلّق بخرز أبيض وخشبي.'.$small,
        'details_en' => 'A wooden keychain in the shape of a hand with an eye and petals of shell, on white and wooden beads.'.$smallEn,
        'photos' => ['shop-2026-12-26/keychains/hamsa-keychain-1.jpg'],
    ],
    'backgammon-keychain' => [
        'name' => 'بورتيكليه طاولة زهر', 'name_en' => 'Backgammon keychain',
        'category' => 'keychains', 'price' => 16, 'sells' => $at(13, 6, 6, 7),
        'details' => 'بورتيكليه مستطيل من الخشب على شكل طاولة زهر صغيرة، خاناتها وقلبها من الصدف الأبيض.'.$small,
        'details_en' => 'A small wooden backgammon board as a keychain, with its points and centre in white shell.'.$smallEn,
        'photos' => ['shop-2026-12-26/keychains/backgammon-keychain-1.jpg'],
    ],
    'anchor-keychain' => [
        'name' => 'بورتيكليه مرساة', 'name_en' => 'Anchor keychain',
        'category' => 'keychains', 'price' => 18, 'sells' => $at(7, 5, 2, 5),
        'details' => 'بورتيكليه بقطعتين من الصدف الأبيض والخشب: مرساة، ومعها قطعة متموّجة، معلّقتان بخرز خشبي ومعدني.'.$small,
        'details_en' => 'A keychain with two pieces of white shell and wood, an anchor and a wavy shape, on wooden and metal beads.'.$smallEn,
        'photos' => ['shop-2026-12-26/keychains/anchor-keychain-1.jpg'],
    ],
    'letter-keychain' => [
        'name' => 'بورتيكليه ياسمينة وحرف', 'name_en' => 'Jasmine and letter keychain',
        'category' => 'keychains', 'price' => 20, 'sells' => $at(8, 7, 2, 7),
        'details' => 'بورتيكليه بقطعتين من الصدف الأبيض والخشب: ياسمينة بقلب أصفر وحرف، معلّقتان بخرز أبيض.'.$small,
        'details_en' => 'A keychain with two pieces of white shell and wood, a jasmine flower with a yellow heart and a letter, on white beads.'.$smallEn,
        'photos' => ['shop-2026-12-26/keychains/letter-keychain-1.jpg'],
    ],
    'jasmine-necklace' => [
        'name' => 'عقد ياسمينة بخرز أزرق', 'name_en' => 'Jasmine necklace with blue beads',
        'category' => 'keychains', 'price' => 22, 'sells' => $at(9, 9, 3, 8),
        'details' => 'عقد بخيوط من الخرز الأزرق الصغير، تتدلّى منه ياسمينة من الصدف الأبيض بقلب أصفر وإطار من الخشب الداكن.'.$small,
        'details_en' => 'A necklace of small blue beads with a white shell jasmine flower, a yellow heart and a dark wooden outline.'.$smallEn,
        'photos' => ['shop-2026-12-26/keychains/jasmine-necklace-1.jpg'],
    ],

    // Ceramic cups
    'script-cup' => [
        'name' => 'فنجان قيشاني بكتابة عربية', 'name_en' => 'Ceramic cup with Arabic writing',
        'category' => 'cups', 'price' => 26, 'sells' => $at(14, 9, 5, 8),
        'details' => 'فنجان قهوة مع صحنه من القيشاني المزجّج بحافة تركوازية، عليه اسم مكتوب بالخط العربي الأزرق بين زهور حمراء وزرقاء.'.$cup,
        'details_en' => 'A glazed ceramic coffee cup with its saucer and a turquoise rim. A name is written on it in blue Arabic letters among red and blue flowers.'.$cupEn,
        'photos' => ['shop-2026-12-26/cups/script-cup-1.jpg'],
    ],
    'swan-cup' => [
        'name' => 'فنجان بصحن على شكل بجعة', 'name_en' => 'Cup with a swan-shaped saucer',
        'category' => 'cups', 'price' => 38, 'sells' => $at(9, 7, 4, 7), 'ends' => 0,
        'details' => 'فنجان قهوة من القيشاني المزجّج يجلس في صحن على شكل بجعة، وعليهما زهور زرقاء وحمراء بحافة تركوازية.'.$cup,
        'details_en' => 'A glazed ceramic coffee cup that sits in a saucer shaped like a swan, both with blue and red flowers and a turquoise rim.'.$cupEn,
        'photos' => ['shop-2026-12-26/cups/swan-cup-1.jpg'],
    ],
    'coral-cup' => [
        'name' => 'فنجان قيشاني بحافة مرجانية', 'name_en' => 'Ceramic cup with a coral rim',
        'category' => 'cups', 'price' => 22, 'sells' => $at(11, 9, 4, 7),
        'details' => 'فنجان قهوة مع صحنه من القيشاني المزجّج بحافة بلون المرجان، عليهما زهور مرجانية وأوراق خضراء وتركوازية.'.$cup,
        'details_en' => 'A glazed ceramic coffee cup with its saucer and a coral rim, painted with coral flowers and green and turquoise leaves.'.$cupEn,
        'photos' => ['shop-2026-12-26/cups/coral-cup-1.jpg'],
    ],
    'red-cup' => [
        'name' => 'فنجان قيشاني بحافة حمراء', 'name_en' => 'Ceramic cup with a red rim',
        'category' => 'cups', 'price' => 22, 'sells' => $at(12, 8, 4, 7),
        'details' => 'فنجان قهوة مع صحنه من القيشاني المزجّج بحافة حمراء، عليهما أغصان وزهور حمراء وأوراق خضراء فوق أرضية فاتحة.'.$cup,
        'details_en' => 'A glazed ceramic coffee cup with its saucer and a red rim, painted with red branches and flowers and green leaves on a light ground.'.$cupEn,
        'photos' => ['shop-2026-12-26/cups/red-cup-1.jpg'],
    ],

    // Shell inlay mirrors
    'hand-mirror' => [
        'name' => 'مرآة يد مطعّمة بالصدف', 'name_en' => 'Hand mirror with shell inlay',
        'category' => 'mirrors', 'price' => 75, 'sells' => $at(15, 15, 4, 14),
        'details' => 'مرآة يد بإطار ومقبض من خشب بني داكن بحافة مزخرفة، عليهما زهور وبتلات من الصدف الأبيض.'.$wood,
        'details_en' => 'A hand mirror with a frame and handle of dark brown wood and a shaped edge, inlaid with flowers and petals of white shell.'.$woodEn,
        'photos' => ['products-extra/08-hand-mirror.png'],
    ],
    'oval-hand-mirror' => [
        'name' => 'مرآة يد بيضوية بغصن من الصدف', 'name_en' => 'Oval hand mirror with a shell branch',
        'category' => 'mirrors', 'price' => 68, 'sells' => $at(8, 9, 3, 7),
        'details' => 'مرآة يد بيضوية بإطار أملس ومقبض قصير من خشب بني داكن، يلتفّ عليهما غصن من زهور الصدف الأبيض.'.$wood,
        'details_en' => 'An oval hand mirror with a smooth frame and a short handle of dark brown wood. A branch of white shell flowers curls around both.'.$woodEn,
        'photos' => ['shop-2026-12-26/mirrors/oval-hand-mirror-1.jpg'],
    ],
    'pocket-mirror-star' => [
        'name' => 'مرآة جيب بزهرة وأوراق من الصدف', 'name_en' => 'Pocket mirror with a flower and leaves',
        'category' => 'mirrors', 'price' => 28, 'sells' => $at(12, 11, 3, 9),
        'details' => 'مرآة جيب مستديرة من الخشب، على غطائها زهرة من الصدف الأبيض بقلب من صدف أبالون، وحولها أوراق ونقاط من الصدف.'.$wood,
        'details_en' => 'A round wooden pocket mirror. The lid carries a white shell flower with an abalone heart, and leaves and dots of shell around it.'.$woodEn,
        'photos' => ['shop-2026-12-26/mirrors/pocket-mirror-star-1.jpg'],
    ],
    'pocket-mirror-flower' => [
        'name' => 'مرآة جيب بوردة وأهلّة من الصدف', 'name_en' => 'Pocket mirror with a rose and crescents',
        'category' => 'mirrors', 'price' => 30, 'sells' => $at(10, 9, 3, 7),
        'details' => 'مرآة جيب مستديرة من الخشب، على غطائها وردة من الصدف الأبيض تحيط بها أهلّة صغيرة وبتلات من صدف أبالون.'.$wood,
        'details_en' => 'A round wooden pocket mirror. The lid carries a white shell rose ringed by small crescents and petals of abalone.'.$woodEn,
        'photos' => ['shop-2026-12-26/mirrors/pocket-mirror-flower-1.jpg'],
    ],
    'pocket-mirror-tulip' => [
        'name' => 'مرآة جيب بزهرة توليب من الصدف', 'name_en' => 'Pocket mirror with a shell tulip',
        'category' => 'mirrors', 'price' => 28, 'sells' => $at(9, 10, 2, 7),
        'details' => 'مرآة جيب مستديرة من الخشب، على غطائها زهرة توليب وزهرتان صغيرتان من الصدف الأبيض، وحولها أوراق من صدف أبالون.'.$wood,
        'details_en' => 'A round wooden pocket mirror. The lid carries a tulip and two small flowers of white shell, with leaves of abalone around them.'.$woodEn,
        'photos' => ['shop-2026-12-26/mirrors/pocket-mirror-tulip-1.jpg'],
    ],

    // Brass coffee pots
    'brass-pot' => [
        'name' => 'دلة نحاس منقوشة', 'name_en' => 'Engraved brass coffee pot',
        'category' => 'brass', 'price' => 65, 'sells' => $at(9, 3, 6, 6),
        'details' => 'دلة قهوة عربية من النحاس، يغطيها نقش كأنه ريش من القاعدة حتى الغطاء، وفوق غطائها ورقة مفرّغة.'.$brass,
        'details_en' => 'An Arabic coffee pot in brass, engraved with a feather-like pattern from foot to lid, with an openwork leaf on top.'.$brassEn,
        'photos' => ['shop-2026-12-26/brass/brass-pot-1.jpg'],
    ],
    'brass-pair' => [
        'name' => 'طقم دلتين بمقبض جانبي', 'name_en' => 'Pair of coffee pots with side handles',
        'category' => 'brass', 'price' => 140, 'sells' => $at(4, 2, 4, 3),
        'details' => 'دلتان من النحاس بمقاسين، لكل منهما مقبض جانبي داكن. عليهما زخارف نباتية بلون الذهب والفضة.'.$brass,
        'details_en' => 'Two brass coffee pots in two sizes, each with a dark side handle and leaf decoration in gold and silver tones.'.$brassEn,
        'photos' => ['shop-2026-12-26/brass/brass-pair-1.jpg'],
    ],
    'brass-three-smooth' => [
        'name' => 'طقم 3 دلال ملساء', 'name_en' => 'Set of 3 smooth coffee pots',
        'category' => 'brass', 'price' => 185, 'old_price' => 210, 'sells' => $at(4, 2, 4, 4),
        'details' => 'ثلاث دلال من النحاس بمقاسات متدرّجة، سطحها أملس لامع، وعليها زخارف نباتية بلون الفضة.'.$brass,
        'details_en' => 'Three brass coffee pots in stepped sizes, smooth and shiny, with leaf decoration in a silver tone.'.$brassEn,
        'photos' => ['shop-2026-12-26/brass/brass-three-smooth-1.jpg'],
    ],
    'brass-three-hammered' => [
        'name' => 'طقم 3 دلال مطروقة بمقبض أسود', 'name_en' => 'Set of 3 hammered coffee pots',
        'category' => 'brass', 'price' => 195, 'sells' => $at(4, 1, 5, 3),
        'details' => 'ثلاث دلال من النحاس المطروق بمقاسات متدرّجة، مقابضها ملفوفة بالأسود، وغطاء كل منها مربوط بسلسلة.'.$brass,
        'details_en' => 'Three hammered brass coffee pots in stepped sizes, with handles wrapped in black and a chain that holds each lid.'.$brassEn,
        'photos' => ['shop-2026-12-26/brass/brass-three-hammered-1.jpg'],
    ],
    'brass-cream-set' => [
        'name' => 'طقم ضيافة كريمي بدلتين وفناجين', 'name_en' => 'Cream coffee set with two pots',
        'category' => 'brass', 'price' => 240, 'sells' => $at(3, 3, 3, 3),
        'details' => 'دلتان من النحاس وفناجين بيضاء في قاعدة من القماش الكريمي المطرّز، لكل قطعة منها مكانها.'.$brass,
        'details_en' => 'Two brass coffee pots and white cups in an embroidered cream fabric base, with a place for each piece.'.$brassEn,
        'photos' => ['shop-2026-12-26/brass/brass-cream-set-1.jpg'],
    ],
    'brass-red-set' => [
        'name' => 'طقم ضيافة أحمر بدلة وفناجين', 'name_en' => 'Red coffee set with one pot',
        'category' => 'brass', 'price' => 165, 'sells' => $at(4, 3, 3, 4),
        'details' => 'دلة من النحاس بمقبض جانبي وفناجين بيضاء في وسادة حمراء مطرّزة بخيوط بلون الذهب، في زواياها شرّابات.'.$brass,
        'details_en' => 'A brass coffee pot with a side handle and white cups in a red cushion embroidered in gold-coloured thread, with tassels at the corners.'.$brassEn,
        'photos' => ['shop-2026-12-26/brass/brass-red-set-1.jpg'],
    ],

    // Ceramic vases
    'verse-vase' => [
        'name' => 'فازة قيشاني بخط عربي', 'name_en' => 'Ceramic vase with Arabic calligraphy',
        'category' => 'vases', 'price' => 130, 'sells' => $at(8, 4, 7, 6),
        'details' => 'فازة من القيشاني المزجّج، يلفّها الخط العربي الأزرق بين شريطين من الزهور.',
        'details_en' => 'A glazed ceramic vase with blue Arabic calligraphy around it between two bands of flowers.',
        'photos' => ['homepage-13/IMG_0382.jpg'],
    ],
    'crown-vase' => [
        'name' => 'فازة قيشاني بحافة مسننة', 'name_en' => 'Ceramic vase with a pointed rim',
        'category' => 'vases', 'price' => 88, 'sells' => $at(9, 5, 5, 6),
        'details' => 'فازة من القيشاني المزجّج، عليها زهور زرقاء وطيور، وحافتها على شكل تاج.',
        'details_en' => 'A glazed ceramic vase with blue flowers and birds, and a rim shaped like a crown.',
        'photos' => ['homepage-13/IMG_0389.jpg'],
    ],
    'love-vase' => [
        'name' => 'فازة «حب» بعنق طويل', 'name_en' => 'Long-necked vase with the word love',
        'category' => 'vases', 'price' => 72, 'sells' => $at(8, 6, 4, 6),
        'details' => 'فازة صغيرة من القيشاني المزجّج بعنق طويل وفوهة مفتوحة. على وسطها كلمة «حب» بالخط العربي الأزرق بين زهور تركوازية وحمراء.',
        'details_en' => 'A small glazed ceramic vase with a long neck and an open mouth. The Arabic word for love is written on it in blue among turquoise and red flowers.',
        'photos' => ['shop-2026-12-26/vases/vase-59-1.jpg'],
    ],
    'blue-flower-vase' => [
        'name' => 'فازة بزهور زرقاء وعنق قصير', 'name_en' => 'Short-necked vase with blue flowers',
        'category' => 'vases', 'price' => 95, 'sells' => $at(6, 4, 4, 4),
        'details' => 'فازة من القيشاني المزجّج بجسم مستدير وعنق قصير ضيّق، تغطيها زهور وأوراق زرقاء وتركوازية وحمراء من دون كتابة.',
        'details_en' => 'A glazed ceramic vase with a round body and a short, narrow neck, covered in blue, turquoise and red flowers and leaves without writing.',
        'photos' => ['shop-2026-12-26/vases/vase-60-1.jpg'],
    ],
    'manners-vase' => [
        'name' => 'فازة «الحلم سيد الأخلاق»', 'name_en' => 'Vase with a saying about forbearance',
        'category' => 'vases', 'price' => 98, 'sells' => $at(5, 3, 4, 4),
        'details' => 'فازة من القيشاني المزجّج بجسم بيضوي وعنق ضيّق. على وجهها عبارة «الحلم سيد الأخلاق» بخط أزرق متداخل، وحولها زهور تركوازية وحمراء.',
        'details_en' => 'A glazed ceramic vase with an oval body and a narrow neck. An Arabic saying, “Forbearance is the best of manners”, is written on it in interlaced blue letters among turquoise and red flowers.',
        'photos' => ['shop-2026-12-26/vases/vase-61-1.jpg'],
    ],
    'heart-vase' => [
        'name' => 'فازة «إذا أحب القلب قلباً»', 'name_en' => 'Vase with a line about the heart',
        'category' => 'vases', 'price' => 115, 'sells' => $at(4, 3, 4, 4),
        'details' => 'فازة من القيشاني المزجّج على شكل جرّة بفوهة قصيرة. على وجهها عبارة «إذا أحب القلب قلباً لا ترى العين عيباً» بالخط العربي الأزرق بين الزهور.',
        'details_en' => 'A jar-shaped glazed ceramic vase with a short mouth. An Arabic line, “When a heart loves a heart, the eye sees no fault”, is written on it in blue among flowers.',
        'photos' => ['shop-2026-12-26/vases/vase-63-1.jpg'],
    ],
    'soul-vase' => [
        'name' => 'فازة «وكنت للروح روحاً»', 'name_en' => 'Vase with a line about the soul',
        'category' => 'vases', 'price' => 140, 'sells' => $at(4, 3, 5, 5),
        'details' => 'فازة من القيشاني المزجّج بجسم كروي وعنق يتّسع إلى فوهة عريضة. على وجهها عبارة «وكنت للروح روحاً» بالخط العربي الأزرق، وحولها زهور كبيرة.',
        'details_en' => 'A glazed ceramic vase with a round body and a neck that opens into a wide mouth. An Arabic line, “You were a soul to the soul”, is written on it in blue among large flowers.',
        'photos' => ['shop-2026-12-26/vases/vase-64-1.jpg'],
    ],
    'footed-vase' => [
        'name' => 'فازة «الله أكبر» بقاعدة عالية', 'name_en' => 'Footed vase inscribed Allahu akbar',
        'category' => 'vases', 'price' => 160, 'sells' => $at(3, 1, 5, 3),
        'details' => 'فازة من القيشاني المزجّج بفوهة عريضة وقاعدة عالية ومقابض على جوانبها. على وسطها «الله أكبر» بالخط العربي الأزرق، وفوقها وتحتها أشرطة من الزهور.',
        'details_en' => 'A glazed ceramic vase with a wide mouth, a high foot and handles on its sides. “Allahu akbar” is written around the middle in blue, with bands of flowers above and below.',
        'photos' => ['shop-2026-12-26/vases/vase-65-1.jpg'],
    ],
    'two-handle-vase' => [
        'name' => 'فازة بمقبضين وعنق عريض', 'name_en' => 'Two-handled vase with a wide neck',
        'category' => 'vases', 'price' => 155, 'sells' => $at(3, 2, 4, 3),
        'details' => 'فازة من القيشاني المزجّج بعنق عريض مفتوح ومقبضين على الجانبين. على وسطها عبارة «الحلم سيد الأخلاق» بالخط العربي الأزرق، وعلى عنقها زهور كبيرة.',
        'details_en' => 'A glazed ceramic vase with a wide, open neck and a handle on each side. The Arabic saying “Forbearance is the best of manners” is written on the middle in blue, with large flowers on the neck.',
        'photos' => ['shop-2026-12-26/vases/vase-66-1.jpg'],
    ],
    'wide-vase' => [
        'name' => 'فازة عريضة بشريط من الخط العربي', 'name_en' => 'Wide vase with a band of calligraphy',
        'category' => 'vases', 'price' => 135, 'sells' => $at(3, 2, 5, 3),
        'details' => 'فازة من القيشاني المزجّج بجسم عريض وعنق مستقيم وقاعدة. يلفّ وسطها سطر واحد من الخط العربي الأزرق، وفوقه وتحته زهور توليب.',
        'details_en' => 'A glazed ceramic vase with a wide body, a straight neck and a foot. One line of blue Arabic calligraphy runs around the middle, with tulips above and below.',
        'photos' => ['shop-2026-12-26/vases/vase-67-1.jpg'],
    ],
    'eye-vase' => [
        'name' => 'فازة «كنت للعين قرّة»', 'name_en' => 'Vase with a line about the eye',
        'category' => 'vases', 'price' => 125, 'sells' => $at(4, 3, 4, 4),
        'details' => 'فازة من القيشاني المزجّج بجسم كروي وفوهة قصيرة عريضة. يلفّها بخط أزرق كبير «كنت للعين قرّة» بين صفّين من الأوراق الزرقاء، وتحتها شريط من الزهور.',
        'details_en' => 'A glazed ceramic vase with a round body and a short, wide mouth. An Arabic line, “You were the joy of the eye”, runs around it in large blue letters between two rows of blue leaves, with a band of flowers below.',
        'photos' => ['shop-2026-12-26/vases/vase-68-1.jpg'],
    ],

    // Wooden tables
    'wavy-table' => [
        'name' => 'طاولة بحافة متموّجة مطعّمة بالصدف', 'name_en' => 'Wavy-edged table with shell inlay',
        'category' => 'tables', 'price' => 480, 'sells' => $at(0, 0, 4, 3),
        'details' => 'طاولة صغيرة من خشب بني داكن بوجه على شكل زهرة وحافة متموّجة، تقف على ساق واحدة بثلاث أرجل منحنية. يغطي الصدف الأبيض وجهها وساقها وأرجلها.'.$table,
        'details_en' => 'A small table in dark brown wood with a flower-shaped top and a wavy edge, on one column with three curved legs. White shell covers the top, the column and the legs.'.$tableEn,
        'photos' => ['shop-2026-12-26/tables/wavy-table-1.jpg'],
    ],
    'star-table' => [
        'name' => 'طاولة قهوة بنجوم من الصدف', 'name_en' => 'Coffee table with shell stars',
        'category' => 'tables', 'price' => 390, 'sells' => $at(0, 5, 0, 3),
        'details' => 'طاولة قهوة بوجه منحنٍ وأرجل خشبية مائلة، تغطي وجهها شبكة من النجوم والأشكال الهندسية من الصدف الأبيض.'.$table,
        'details_en' => 'A coffee table with a curved top and slanted wooden legs. A net of white shell stars and geometric shapes covers the top.'.$tableEn,
        'photos' => ['shop-2026-12-26/tables/star-table-1.jpg'],
    ],
    'rose-table' => [
        'name' => 'طاولة دائرية بورود من الصدف', 'name_en' => 'Round table with shell roses',
        'category' => 'tables', 'price' => 450, 'sells' => $at(0, 0, 4, 3),
        'details' => 'طاولة دائرية بحافة متعرّجة تقف على ساق مخروطة وقاعدة مستديرة. على وجهها ورود وأوراق كبيرة من الصدف الأبيض.'.$table,
        'details_en' => 'A round table with a scalloped edge on a turned column and a round base. Large roses and leaves of white shell cover the top.'.$tableEn,
        'photos' => ['shop-2026-12-26/tables/rose-table-1.jpg'],
    ],
    'flower-table' => [
        'name' => 'طاولة قهوة بزهور ودوائر من الصدف', 'name_en' => 'Coffee table with shell flowers and circles',
        'category' => 'tables', 'price' => 380, 'sells' => $at(0, 5, 0, 2),
        'details' => 'طاولة قهوة بوجه منحنٍ وأرجل خشبية مائلة، على وجهها صفوف من الزهور والدوائر من الصدف الأبيض فوق خشب بني داكن.'.$table,
        'details_en' => 'A coffee table with a curved top and slanted wooden legs. Rows of white shell flowers and circles lie on dark brown wood.'.$tableEn,
        'photos' => ['shop-2026-12-26/tables/flower-table-1.jpg'],
    ],
    'fine-table' => [
        'name' => 'طاولة قهوة ببتلات ناعمة من الصدف', 'name_en' => 'Coffee table with fine shell petals',
        'category' => 'tables', 'price' => 360, 'sells' => $at(0, 5, 0, 3),
        'details' => 'طاولة قهوة بوجه منحنٍ وأرجل خشبية مائلة، على وجهها زهور رفيعة بأربع بتلات صغيرة من الصدف، تصل بينها خطوط فاتحة.'.$table,
        'details_en' => 'A coffee table with a curved top and slanted wooden legs. Fine flowers of four small shell petals cover the top, joined by light lines.'.$tableEn,
        'photos' => ['shop-2026-12-26/tables/fine-table-1.jpg'],
    ],
    'round-table-set' => [
        'name' => 'طقم 3 طاولات دائرية بأرجل معدنية', 'name_en' => 'Set of 3 round tables with metal legs',
        'category' => 'tables', 'price' => 620, 'sells' => $at(0, 4, 0, 2),
        'details' => 'ثلاث طاولات دائرية بمقاسات متدرّجة، يدخل بعضها تحت بعض. وجوهها من الخشب، وعلى طرف كل منها قطع صغيرة من الصدف، وأرجلها وقواعدها معدنية.'.$table,
        'details_en' => 'Three round tables in stepped sizes that slide under each other. The tops are wood with small pieces of shell on one side, the legs and bases metal.'.$tableEn,
        'photos' => ['shop-2026-12-26/tables/round-table-set-1.jpg'],
    ],
    'nested-table-set' => [
        'name' => 'طقم 3 طاولات محفورة متداخلة', 'name_en' => 'Set of 3 carved nesting tables',
        'category' => 'tables', 'price' => 690, 'sells' => $at(0, 0, 4, 2),
        'details' => 'ثلاث طاولات مستطيلة من الخشب بمقاسات متدرّجة، يدخل بعضها تحت بعض. وجوهها محفورة بأغصان ومطعّمة بالصدف، وعلى أرجلها زخارف محفورة.'.$table,
        'details_en' => 'Three rectangular wooden tables in stepped sizes that slide under each other. The tops are carved with branches and inlaid with shell, and the legs are carved too.'.$tableEn,
        'photos' => ['shop-2026-12-26/tables/nested-table-set-1.webp'],
    ],

    // Backgammon sets
    'backgammon' => [
        'name' => 'صندوق طاولة زهر مطعّم بالصدف', 'name_en' => 'Backgammon box with shell inlay',
        'category' => 'backgammon', 'price' => 260, 'sells' => $at(5, 3, 9, 5), 'ends' => 1,
        'details' => 'صندوق لعب من الخشب بوجهين: رقعة شطرنج من صدف أبالون والصدف الأبيض من الخارج، وطاولة زهر مطعّمة من الداخل. حولهما أغصان وزهور من الصدف، وعلى الحافة شريط من القطع الصغيرة.'.$wood,
        'details_en' => 'A wooden game box with two sides: a chessboard of abalone and white shell outside, and an inlaid backgammon board inside. Shell branches and flowers surround both, with a band of small pieces along the edge.'.$woodEn,
        'photos' => ['shop-2026-12-26/game-tables/backgammon-1.png', 'shop-2026-12-26/game-tables/backgammon-2.png', 'shop-2026-12-26/game-tables/backgammon-3.png', 'shop-2026-12-26/game-tables/backgammon-4.png'],
    ],

    // Wooden bags
    'star-clutch' => [
        'name' => 'شنتة خشب بأربع نجوم من الصدف', 'name_en' => 'Wooden clutch with four shell stars',
        'category' => 'bags', 'price' => 175, 'sells' => $at(6, 12, 6, 12),
        'details' => 'شنتة يد صلبة من الخشب بزوايا مدوّرة. على وجهها أربع نجوم ثمانية من الصدف والخشب الخمري فوق أرضية من صدف أبالون، ولها كرتان خشبيتان للإغلاق. بطانتها قماش منقوش بلون كريمي.'.$wood,
        'details_en' => 'A hard wooden clutch with rounded corners. Four eight-point stars of shell and wine-coloured wood lie on abalone shell; two wooden balls close it, and the lining is a cream patterned fabric.'.$woodEn,
        'photos' => ['shop-2026-12-26/bags/star-clutch-1.png', 'shop-2026-12-26/bags/star-clutch-2.png'],
    ],
    'handle-bag' => [
        'name' => 'شنتة خشب بمقبض من الصدف', 'name_en' => 'Wooden bag with a shell handle',
        'category' => 'bags', 'price' => 195, 'sells' => $at(3, 9, 4, 7),
        'details' => 'شنتة يد صلبة من خشب بني داكن، على وجهها نجوم صغيرة من الصدف، ولها مقبض أسطواني مكسوّ بالصدف.'.$wood,
        'details_en' => 'A hard handbag in dark brown wood with small shell stars on its face and a round handle covered in shell.'.$woodEn,
        'photos' => ['shop-2026-12-26/bags/handle-bag-1.png'],
    ],
    'geometric-bag' => [
        'name' => 'شنتة خشب بزخرفة هندسية من الصدف', 'name_en' => 'Wooden clutch with a geometric shell pattern',
        'category' => 'bags', 'price' => 185, 'sells' => $at(4, 9, 4, 8),
        'details' => 'شنتة يد مستطيلة من خشب بني محمرّ، على وجهها نجمة هندسية كبيرة من الصدف الفاتح تمتد خطوطها إلى الأطراف، ولها كرتان مكسوّتان بالصدف للإغلاق.'.$wood,
        'details_en' => 'A rectangular clutch in reddish brown wood. A large geometric star of pale shell spreads its lines to the edges, and two shell-covered balls close it.'.$woodEn,
        'photos' => ['shop-2026-12-26/bags/geometric-bag-1.png', 'shop-2026-12-26/bags/geometric-bag-2.png'],
    ],

    // Mosaic trays
    'oval-tray' => [
        'name' => 'صينية بيضوية مزخرفة', 'name_en' => 'Decorated oval tray',
        'category' => 'mosaic-trays', 'price' => 110, 'sells' => $at(12, 12, 6, 10),
        'details' => 'صينية تقديم بيضوية من الخشب بحافة مرفوعة داكنة، في وسطها معيّن من الموزاييك حوله زخرفة محفورة، ويحيط بها شريط مطعّم.'.$tray,
        'details_en' => 'An oval wooden serving tray with a dark raised rim. A mosaic diamond lies in the middle with carved decoration around it, ringed by an inlaid band.'.$trayEn,
        'photos' => ['shop-2026-12-26/mosaic-trays/oval-tray-1.png', 'products-extra/13-oval-tray-open-door-wide.png', 'products-extra/14-oval-tray-orchard-wide.png', 'products-extra/15-oval-tray-oud-night-wide.png'],
    ],
    'lattice-tray' => [
        'name' => 'صينية مثمّنة بشبك محفور', 'name_en' => 'Octagonal tray with carved lattice',
        'category' => 'mosaic-trays', 'price' => 92, 'sells' => $at(9, 8, 4, 8),
        'details' => 'صينية بثمانية أضلاع وإطار من خشب فاتح، تملأ وجهها أغصان محفورة كالشبك، وفي وسطها معيّن من الموزاييك، وحولها شريط هندسي ملوّن.'.$tray,
        'details_en' => 'An eight-sided tray with a light wooden frame. Carved lattice fills its face, with a mosaic diamond in the middle and a coloured geometric band around it.'.$trayEn,
        'photos' => ['shop-2026-12-26/mosaic-trays/lattice-tray-1.png'],
    ],
    'smooth-tray' => [
        'name' => 'صينية مثمّنة بوجه أملس', 'name_en' => 'Octagonal tray with a smooth face',
        'category' => 'mosaic-trays', 'price' => 78, 'old_price' => 90, 'sells' => $at(10, 9, 3, 8),
        'details' => 'صينية بثمانية أضلاع وإطار من خشب فاتح، وجهها أملس بلون الخشب، في وسطها معيّن من الموزاييك حوله أربع زهرات من الصدف، وعلى حافتها شريط هندسي ملوّن.'.$tray,
        'details_en' => 'An eight-sided tray with a light wooden frame and a smooth wooden face. A mosaic diamond lies in the middle among four shell flowers, with a coloured geometric band along the edge.'.$trayEn,
        'photos' => ['shop-2026-12-26/mosaic-trays/smooth-tray-1.png'],
    ],

    // Shell inlay trays
    'wavy-tray' => [
        'name' => 'صينية مثمّنة محفورة ومطعّمة بالصدف', 'name_en' => 'Carved octagonal tray with shell inlay',
        'category' => 'shell-trays', 'price' => 82, 'old_price' => 95, 'sells' => $at(18, 14, 6, 15),
        'details' => 'صينية تقديم من الخشب بثمانية أضلاع وحافة متموّجة، في وسطها زخرفة نباتية محفورة وبتلات من الصدف. في كل طرف قصير منها فتحة للحمل.'.$tray,
        'details_en' => 'A wooden serving tray with eight sides and a wavy edge, carved leaves and shell petals in the middle, and a handle opening at each short end.'.$trayEn,
        'photos' => ['homepage-13/scene-courtyard.png', 'homepage-13/scene-hospitality-a1.png', 'homepage-13/scene-stone-tray.png'],
    ],
    'vine-tray' => [
        'name' => 'صينية محفورة بأغصان ملتفّة', 'name_en' => 'Tray carved with curling branches',
        'category' => 'shell-trays', 'price' => 98, 'sells' => $at(10, 9, 4, 8),
        'details' => 'صينية تقديم من الخشب بثمانية أضلاع وحافة مستقيمة، تملأ وجهها وجوانبها أغصان محفورة، وبينها بتلات من الصدف الأبيض ووردة في الوسط.'.$tray,
        'details_en' => 'A wooden serving tray with eight sides and a straight edge. Carved branches fill its face and sides, with white shell petals among them and a flower in the middle.'.$trayEn,
        'photos' => ['shop-2026-12-26/shell-trays/vine-tray-1.png', 'products-extra/06-carved-octagon-tray.png'],
    ],

    // Shell inlay boxes and mosaic boxes
    'jewellery-box' => [
        'name' => 'علبة مجوهرات بأغصان الصدف', 'name_en' => 'Jewellery box with shell branches',
        'category' => 'shell-boxes', 'price' => 120, 'sells' => $at(14, 13, 5, 13),
        'details' => 'علبة مستطيلة منخفضة من خشب بلون العسل، على غطائها وردة حولها ثماني زهور من الصدف الأبيض، وعلى جوانبها أغصان وزهور توليب.'.$wood,
        'details_en' => 'A low rectangular box in honey-coloured wood. The lid carries a flower ringed by eight white shell blossoms, the sides branches and tulips.'.$woodEn,
        'photos' => ['products-extra/24-vine-jewellery-box-gift.png', 'shop-2026-12-26/shell-boxes/jewellery-box-2.png'],
    ],
    'star-circle-box' => [
        'name' => 'صندوق بنجمة ودوائر من الصدف', 'name_en' => 'Box with shell star and circles',
        'category' => 'shell-boxes', 'price' => 150, 'sells' => $at(7, 8, 4, 6), 'ends' => 0,
        'details' => 'صندوق مربّع من خشب بني داكن، على غطائه نجمة داخل دائرة وحولها زهور من الصدف، وعلى جوانبه أغصان ملتفّة.'.$wood,
        'details_en' => 'A square box in dark brown wood. The lid carries a star in a circle with shell flowers around it, the sides curling branches.'.$woodEn,
        'photos' => ['products-extra/16-star-medallion-box-baby.png', 'shop-2026-12-26/shell-boxes/star-circle-box-2.png'],
    ],
    'branch-box' => [
        'name' => 'صندوق بأغصان الصدف الأبيض', 'name_en' => 'Box with white shell branches',
        'category' => 'shell-boxes', 'price' => 190, 'sells' => $at(6, 7, 6, 6),
        'details' => 'صندوق مربّع من خشب بني داكن، على غطائه وردة وحولها أغصان ملتفّة وزهور من الصدف الأبيض فوق أرضية محفورة.'.$wood,
        'details_en' => 'A square box in dark brown wood. The lid carries a flower among curling branches and blossoms of white shell on a carved ground.'.$woodEn,
        'photos' => ['products-extra/10-pearl-scroll-box.png'],
    ],
    'octagon-box' => [
        'name' => 'صندوق موزاييك مثمّن', 'name_en' => 'Octagonal mosaic box',
        'category' => 'mosaic-boxes', 'price' => 140, 'sells' => $at(12, 8, 6, 9),
        'details' => 'صندوق بثمانية أضلاع يغطيه الموزاييك: نجمة كبيرة على الغطاء من قطع صغيرة ملوّنة، وأشرطة هندسية على الجوانب.'.$wood,
        'details_en' => 'An eight-sided box covered in mosaic: a large star of small coloured pieces on the lid and geometric bands on the sides.'.$woodEn,
        'photos' => ['products-extra/09-mosaic-octagon-box.png'],
    ],
    'abalone-star-box' => [
        'name' => 'صندوق بنجوم من صدف أبالون', 'name_en' => 'Box with abalone shell stars',
        'category' => 'shell-boxes', 'price' => 210, 'sells' => $at(4, 3, 8, 7),
        'details' => 'صندوق بأكتاف مدوّرة وأرجل قصيرة، تغطيه نجوم متداخلة من صدف أبالون بألوان بين الأزرق والأخضر.'.$wood,
        'details_en' => 'A box with rounded shoulders and short legs, covered in interlaced stars of abalone shell between blue and green.'.$woodEn,
        'photos' => ['shop-2026-12-26/shell-boxes/abalone-star-box-1.png', 'products-extra/01-abalone-star-box-wide.png'],
    ],
    'twin-star-box' => [
        'name' => 'صندوق موزاييك طويل بنجمتين', 'name_en' => 'Long mosaic box with two stars',
        'category' => 'mosaic-boxes', 'price' => 135, 'sells' => $at(7, 5, 4, 6),
        'details' => 'صندوق طويل بزوايا مقصوصة، على غطائه نجمتان من الموزاييك جنباً إلى جنب، وحولهما أشرطة هندسية وقطع من الصدف.'.$wood,
        'details_en' => 'A long box with cut corners. Two mosaic stars lie side by side on the lid, with geometric bands and pieces of shell around them.'.$woodEn,
        'photos' => ['shop-2026-12-26/mosaic-boxes/twin-star-box-1.webp'],
    ],
    'pearl-star-box' => [
        'name' => 'صندوق بنجوم من الصدف الأبيض', 'name_en' => 'Box with white shell stars',
        'category' => 'shell-boxes', 'price' => 220, 'sells' => $at(4, 4, 8, 7),
        'details' => 'صندوق بأكتاف مدوّرة وأرجل قصيرة، تغطيه نجوم وأشكال هندسية من الصدف الأبيض اللامع بين خطوط داكنة رفيعة.'.$wood,
        'details_en' => 'A box with rounded shoulders and short legs, covered in stars and geometric shapes of shiny white shell between fine dark lines.'.$woodEn,
        'photos' => ['shop-2026-12-26/shell-boxes/pearl-star-box-1.png', 'products-extra/02-pearl-star-box-wide.png'],
    ],
    'leaf-box' => [
        'name' => 'صندوق محفور بورقة شجر', 'name_en' => 'Box carved with a large leaf',
        'category' => 'shell-boxes', 'price' => 155, 'sells' => $at(5, 5, 4, 5),
        'details' => 'صندوق مستطيل من الخشب، على غطائه ورقة شجر كبيرة محفورة بارزة، وحولها وعلى جوانبه أغصان محفورة وبتلات من الصدف الأبيض. بطانته قماش مزهّر.'.$wood,
        'details_en' => 'A rectangular wooden box with a large leaf carved in relief on the lid. Carved branches and white shell petals surround it and cover the sides, and the lining is a flowered fabric.'.$woodEn,
        'photos' => ['shop-2026-12-26/shell-boxes/leaf-box-1.png', 'shop-2026-12-26/shell-boxes/leaf-box-2.png'],
    ],
    'carved-flower-box' => [
        'name' => 'صندوق محفور بوردة من الصدف', 'name_en' => 'Carved box with a shell flower',
        'category' => 'shell-boxes', 'price' => 175, 'sells' => $at(5, 6, 4, 6),
        'details' => 'صندوق مربّع منخفض من خشب بلون العسل، على غطائه وردة من الصدف الأبيض داخل دائرة محفورة، وفي زواياه بتلات من الصدف. جوانبه محفورة، وبطانته مخمل خمري.'.$wood,
        'details_en' => 'A low square box in honey-coloured wood. The lid carries a white shell flower inside a carved circle, with shell petals in the corners. The sides are carved, and the lining is wine-coloured velvet.'.$woodEn,
        'photos' => ['shop-2026-12-26/shell-boxes/carved-flower-box-1.png', 'shop-2026-12-26/shell-boxes/carved-flower-box-2.png'],
    ],
    'petal-box' => [
        'name' => 'صندوق محفور ببتلات من الصدف', 'name_en' => 'Carved box with shell petals',
        'category' => 'shell-boxes', 'price' => 160, 'sells' => $at(8, 8, 5, 6),
        'details' => 'صندوق من خشب بني داكن تغطيه أغصان محفورة، وعلى غطائه وردة من الصدف حولها بتلات بيضاء.'.$wood,
        'details_en' => 'A box in dark brown wood covered in carved branches, with a shell flower and white petals on the lid.'.$woodEn,
        'photos' => ['shop-2026-12-26/shell-boxes/petal-box-1.png', 'products-extra/03-carved-tulip-box-wide.png'],
    ],
    'mosaic-chest' => [
        'name' => 'صندوق موزاييك مقبّب بقفل', 'name_en' => 'Domed mosaic chest with a clasp',
        'category' => 'mosaic-boxes', 'price' => 150, 'sells' => $at(6, 4, 5, 6),
        'details' => 'صندوق بغطاء مقبّب وأرجل كروية صغيرة وقفل معدني بلون الذهب. على الغطاء معيّن من الموزاييك والصدف وحوله أشرطة هندسية.'.$wood,
        'details_en' => 'A chest with a domed lid, small round feet and a gold-coloured metal clasp. The lid carries a diamond of mosaic and shell inside geometric bands.'.$woodEn,
        'photos' => ['shop-2026-12-26/mosaic-boxes/mosaic-chest-1.jpg'],
    ],
    'flower-box' => [
        'name' => 'صندوق مربّع بزهور الصدف الأبيض', 'name_en' => 'Square box with white shell flowers',
        'category' => 'shell-boxes', 'price' => 185, 'sells' => $at(8, 9, 7, 12),
        'details' => 'صندوق مربّع بجوانب منتفخة من خشب بني داكن. على غطائه وردة من الصدف بثماني بتلات، وعلى جوانبه زهور وأغصان من الصدف الأبيض فوق أرضية سوداء.'.$wood,
        'details_en' => 'A square box with rounded sides in dark brown wood. The lid carries an eight-petal shell flower, the sides flowers and branches of white shell on black.'.$woodEn,
        'photos' => ['homepage-13/scene-roses.png', 'homepage-13/detail-hammam.png', 'homepage-13/hero-study.png', 'homepage-13/scene-rooftop.png'],
    ],
    'sun-box' => [
        'name' => 'صندوق موزاييك بشمس ملوّنة', 'name_en' => 'Mosaic box with a coloured sun',
        'category' => 'mosaic-boxes', 'price' => 95, 'sells' => $at(10, 7, 3, 7),
        'details' => 'صندوق يغطي غطاءه الموزاييك: شمس كبيرة من قطع حمراء وصفراء وبيضاء في الوسط، وحولها إطار من الأشكال السداسية وشريط أصفر وأسود.'.$wood,
        'details_en' => 'A box with a mosaic lid: a large sun of red, yellow and white pieces in the middle, inside a frame of hexagons and a yellow and black band.'.$woodEn,
        'photos' => ['shop-2026-12-26/mosaic-boxes/sun-box-1.webp'],
    ],
    'purple-flower-box' => [
        'name' => 'صندوق بزهور الصدف البنفسجي', 'name_en' => 'Box with lilac shell flowers',
        'category' => 'shell-boxes', 'price' => 225, 'sells' => $at(4, 5, 7, 7),
        'details' => 'صندوق مربّع بأكتاف مدوّرة وأرجل قصيرة، تغطيه زهور من الصدف المائل إلى البنفسجي بقلوب خمرية فوق أرضية من صدف أبالون، وحولها إطارات من خشب فاتح.'.$wood,
        'details_en' => 'A square box with rounded shoulders and short legs, covered in lilac shell flowers with wine-coloured hearts on abalone shell, framed in light wood.'.$woodEn,
        'photos' => ['shop-2026-12-26/shell-boxes/purple-flower-box-1.png', 'shop-2026-12-26/shell-boxes/purple-flower-box-2.png'],
    ],
    'square-star-box' => [
        'name' => 'صندوق موزاييك مربّع بنجمة', 'name_en' => 'Square mosaic box with a star',
        'category' => 'mosaic-boxes', 'price' => 115, 'sells' => $at(9, 6, 4, 7),
        'details' => 'صندوق مربّع، على غطائه نجمة من الموزاييك داخل معيّن أسود، وفي زواياه قطع من الصدف، وعلى جوانبه شريط هندسي.'.$wood,
        'details_en' => 'A square box with a mosaic star inside a black diamond on the lid, pieces of shell in the corners and a geometric band on the sides.'.$woodEn,
        'photos' => ['shop-2026-12-26/mosaic-boxes/square-star-box-1.webp'],
    ],
    'blue-chest' => [
        'name' => 'صندوق مقبّب بالصدف الأزرق', 'name_en' => 'Domed chest in blue shell',
        'category' => 'shell-boxes', 'price' => 215, 'old_price' => 240, 'sells' => $at(9, 6, 12, 14),
        'details' => 'صندوق مستطيل بغطاء مقبّب وجوانب منتفخة، أرضيته من صدف أبالون الأزرق المائل إلى الأخضر، وعليها أغصان وزهور من الصدف الأبيض والخشب. إطاراته من خشب بني محمرّ، وبطانته قماش مزهّر.'.$wood,
        'details_en' => 'A rectangular chest with a domed lid and rounded sides. Branches and flowers of white shell and wood lie on blue-green abalone shell, framed in reddish brown wood, with a flowered fabric lining.'.$woodEn,
        'photos' => ['homepage-13/hero-window.png', 'homepage-13/detail-threads.png', 'homepage-13/scene-henna.png', 'homepage-13/scene-souq.png', 'products-extra/22-blue-dome-chest-brazier-wide.png'],
    ],
    'hexagon-box' => [
        'name' => 'صندوق موزاييك بنجمة سداسية', 'name_en' => 'Mosaic box with a six-point star',
        'category' => 'mosaic-boxes', 'price' => 105, 'sells' => $at(8, 5, 4, 6),
        'details' => 'صندوق مستطيل بألوان الخشب الداكنة، على غطائه نجمة كبيرة بستة رؤوس في وسطها شكل سداسي من الموزاييك، وبينها قطع مثلّثة من الصدف.'.$wood,
        'details_en' => 'A rectangular box in dark wood tones. A large six-point star with a mosaic hexagon at its heart covers the lid, with small triangles of shell.'.$woodEn,
        'photos' => ['shop-2026-12-26/mosaic-boxes/hexagon-box-1.webp'],
    ],
    'amber-chest' => [
        'name' => 'صندوق مقبّب بالصدف والعنبر', 'name_en' => 'Domed chest in shell and amber',
        'category' => 'shell-boxes', 'price' => 230, 'sells' => $at(5, 4, 10, 8),
        'details' => 'صندوق مستطيل بغطاء مقبّب، أرضيته من مربعات الصدف الأبيض، وعليها أغصان وزهور من خشب بلون العنبر والبني والداكن.'.$wood,
        'details_en' => 'A rectangular chest with a domed lid. Branches and flowers of amber, brown and dark wood lie on squares of white shell.'.$woodEn,
        'photos' => ['products-extra/20-amber-dome-chest-stone.png', 'products-extra/25-amber-dome-chest-open.png', 'products-extra/26-amber-dome-chest-green.png', 'shop-2026-12-26/shell-boxes/amber-chest-4.png'],
    ],
];
