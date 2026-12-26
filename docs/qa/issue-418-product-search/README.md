# Product search: 40 searches before and after (#418)

The shop, the searches and the expected products are in [product-search.json](../../../backend/tests/Fixtures/product-search.json). They were written and committed (`0eaab4717`) before any search code. Numbers are product ids, in the order the customer sees them. The products before "then" must all come first, in any order; the ones after "then" may follow; nothing else may show.

Right before the work: 14 of 40. After it: 40 of 40 with the engine, and 40 of 40 without it.

| Typed | What it tries | Expected | Before | After, engine | After, no engine |
| --- | --- | --- | --- | --- | --- |
| صندوق | الكلمة متل ما هي بالاسم | 2, 6, 8, 10, 11, 12, 13, 15 (then 7) | ✓ 2, 6, 8, 10, 11, 12, 13, 15 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 |
| الصندوق | مع ال التعريف | 2, 6, 8, 10, 11, 12, 13, 15 (then 7) | ✗ none | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 |
| صند | أول الكلمة بس | 2, 6, 8, 10, 11, 12, 13, 15 (then 7) | ✓ 2, 6, 8, 10, 11, 12, 13, 15 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 |
| صندوف | حرف غلط | 2, 6, 8, 10, 11, 12, 13, 15 (then 7) | ✗ none | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 |
| صندق | حرف ناقص | 2, 6, 8, 10, 11, 12, 13, 15 (then 7) | ✗ none | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 |
| سندوق | أول حرف غلط | 2, 6, 8, 10, 11, 12, 13, 15 (then 7) | ✗ none | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 |
| صناديق | جمع، واسم تصنيف | 2, 6, 7, 8, 10, 11, 12, 13, 15 | ✓ 2, 6, 7, 8, 10, 11, 12, 13, 15 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 | ✓ 2, 6, 8, 10, 11, 12, 13, 15, 7 |
| صندوق موزاييك | الاسم قبل التصنيف | 13 (then 6) | ✓ 13 | ✓ 13, 6 | ✓ 13, 6 |
| موزايك | كتابة تانية شائعة | 13, 16 (then 6) | ✗ none | ✓ 13, 16, 6 | ✓ 13, 16, 6 |
| صينية | الكلمة متل ما هي بالاسم | 3, 14, 19 | ✓ 3, 14, 19 | ✓ 3, 14, 19 | ✓ 3, 14, 19 |
| صينيه | ه بدل ة | 3, 14, 19 | ✗ none | ✓ 3, 14, 19 | ✓ 3, 14, 19 |
| علبه | ه بدل ة | 7 | ✗ none | ✓ 7 | ✓ 7 |
| شنطة | متل ما بيحكوها الناس، والاسم «شنتة» | 4, 9 | ✗ none | ✓ 9, 4 | ✓ 4, 9 |
| مزهرية | كلمة تانية لـ«فازة» | 1, 5 | ✗ none | ✓ 1, 5 | ✓ 1, 5 |
| مرايا | جمع، واسم تصنيف | 16, 22 | ✓ 16, 22 | ✓ 16, 22 | ✓ 16, 22 |
| نجمة | بالاسم «بنجمة» | 10 (then 4, 11) | ✓ 10 | ✓ 10 | ✓ 10 |
| مطعمة بالصدف | بالاسم «ومطعّمة» | 3 (then 6) | ✗ none | ✓ 3, 6 | ✓ 3, 6 |
| صدف | بالاسم «بالصدف» و«الصدف» | 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 15 (then 14) | ✗ 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 14, 15 | ✓ 2, 3, 6, 7, 8, 10, 11, 12, 15, 9, 4, 14 | ✓ 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 15, 14 |
| ابريق | ا بدل إ | 18 | ✗ none | ✓ 18 | ✓ 18 |
| ٤٠ سم | أرقام عربية، والاسم 40 | 19 | ✗ none | ✓ 19 | ✓ 19 |
| نُحاس | تشكيل | 17, 18, 19 | ✗ none | ✓ 17, 18, 19 | ✓ 18, 19, 17 |
| صندوق عنبر | كلمتين مو ورا بعض | 15 | ✗ none | ✓ 15 | ✓ 15 |
| بدي صندوق صدف | كلام زيادة | 2, 6, 8, 10, 11, 12, 15 (then 7) | ✗ none | ✓ 2, 6, 8, 10, 11, 12, 15, 7 | ✓ 2, 6, 8, 10, 11, 12, 15, 7 |
| صندوق مع الصدف | كلمة وصل | 2, 6, 8, 10, 11, 12, 15 (then 7) | ✗ none | ✓ 2, 8, 10, 11, 12, 15, 6, 7 | ✓ 2, 6, 8, 10, 11, 12, 15, 7 |
| box | الاسم الإنكليزي يلي كتبه الموظف | 2, 6, 7, 10, 11, 12, 13 (then 8, 15) | ✗ none | ✓ 10, 11, 2, 6, 7, 12, 13, 8, 15 | ✓ 2, 6, 7, 10, 11, 12, 13, 8, 15 |
| Wooden bag | الاسم الإنكليزي يلي انترجم لحاله | 9 (then 4) | ✗ none | ✓ 9, 4 | ✓ 9, 4 |
| mosaic | إنكليزي، والاسم قبل التصنيف | 13, 16, 22 (then 6) | ✗ 22 | ✓ 22, 13, 16, 6 | ✓ 22, 13, 16, 6 |
| mosiac | حرفين مقلوبين | 13, 16, 22 (then 6) | ✗ none | ✓ 22, 13, 16, 6 | ✓ 22, 13, 16, 6 |
| backgamon | حرف ناقص بالإنكليزي | 6 | ✗ none | ✓ 6 | ✓ 6 |
| trays | جمع إنكليزي | 3, 14, 19 | ✗ none | ✓ 3, 14, 19 | ✓ 3, 14, 19 |
| jewelry | الكتابة الأميركية، والاسم jewellery | 7 | ✗ none | ✓ 7 | ✓ 7 |
| Traditional Gifts | التصنيف بالإنكليزي | 20, 21 | ✗ none | ✓ 20, 21 | ✓ 20, 21 |
| Copperware | التصنيف الإنكليزي يلي انترجم لحاله | 17, 18, 19 | ✗ none | ✓ 17, 18, 19 | ✓ 17, 18, 19 |
| نحاسيات | التصنيف بالعربي | 17, 18, 19 | ✓ 17, 18, 19 | ✓ 17, 18, 19 | ✓ 17, 18, 19 |
| قطة | ما إلها علاقة | none | ✓ none | ✓ none | ✓ none |
| سيارة | ما إلها علاقة | none | ✓ none | ✓ none | ✓ none |
| علكة | ما إلها علاقة، وبتشبه «علبة» | none | ✓ none | ✓ none | ✓ none |
| كتاب | ما إلها علاقة | none | ✓ none | ✓ none | ✓ none |
| laptop | ما إلها علاقة | none | ✓ none | ✓ none | ✓ none |
| pizza | ما إلها علاقة | none | ✓ none | ✓ none | ✓ none |

Three of the 34 searches that name something («صندق», «سندوق», «بدي صندوق صدف») get no answer from the engine itself, and the database answers them, as [ADR 0062](../../../decisions/0062-product-search-with-meilisearch.md) describes.

## The products

| Id | Name | English name | Category |
| --- | --- | --- | --- |
| 1 | فازة قيشاني بخط عربي | Ceramic vase with Arabic calligraphy | فازات قيشاني |
| 2 | صندوق مربّع بزهور الصدف الأبيض | Square box with white shell flowers | صناديق صدف |
| 3 | صينية مثمّنة محفورة ومطعّمة بالصدف | Carved octagonal tray with shell inlay | صواني صدف |
| 4 | شنتة خشب بأربع نجوم من الصدف | Wooden clutch with four shell stars | شناتي خشب |
| 5 | فازة قيشاني بحافة مسننة | Ceramic vase with a pointed rim | فازات قيشاني |
| 6 | صندوق طاولة زهر مطعّم بالصدف | Backgammon box with shell inlay | صناديق موزاييك |
| 7 | علبة مجوهرات بأغصان الصدف | Jewellery box with shell branches | صناديق صدف |
| 8 | صندوق مقبّب بالصدف الأزرق | Domed chest in blue shell | صناديق صدف |
| 9 | شنتة خشب بمقبض من الصدف | Wooden bag with a shell handle | شناتي خشب |
| 10 | صندوق بنجمة ودوائر من الصدف | Box with a star and circles in shell | صناديق صدف |
| 11 | صندوق بنجوم من صدف أبالون | Box with abalone shell stars | صناديق صدف |
| 12 | صندوق محفور ببتلات من الصدف | Carved box with shell petals | صناديق صدف |
| 13 | صندوق موزاييك مثمّن | Octagonal mosaic box | صناديق موزاييك |
| 14 | صينية بيضوية مزخرفة | Decorated oval tray | صواني صدف |
| 15 | صندوق مقبّب بالصدف والعنبر | Domed chest in shell and amber | صناديق صدف |
| 16 | مرآة موزاييك دائرية | Round mosaic mirror | مرايا |
| 17 | فانوس نحاسي كبير | Large brass lantern | نحاسيات |
| 18 | إبريق نحاس للضيافة | Brass serving jug | نحاسيات |
| 19 | صينية نحاس محفورة، دائرية 40 سم | Engraved Copper Tray, Round, 40 cm | نحاسيات |
| 20 | معلّقة جدارية من البروكار | Brocade wall hanging | هدايا تقليدية |
| 21 | طقم شموع بالعنبر | Amber candle set | هدايا تقليدية |
| 22 | Mosaic Mirror |  | مرايا |

## Run it again

- Without the engine, as on GitHub: `cd backend && php artisan test --filter=ProductSearch`
- With the real engine, on the laptop: `npm run test:search`. It also types every word of every name, the first three and four letters of each, and every single mistake in the words of five letters or more.

Two of those mistakes find another product instead: «داريه» is as close to «دائرية» as to «جدارية», and «بنجم» is the beginning of «بنجمة». The test names both.

## On the laptop, beside the three AI services

Measured on 2026-12-26 with the final code, Meilisearch 1.60.2 and 210 real product names.

| What | Result |
| --- | --- |
| Memory of the engine | 73 MB after 600 searches, 86 MB at most |
| Disk | 356 MB for the program (outside the repository), under 1 MB for the index |
| The engine's answer to Laravel, 600 searches | median 1.2 ms, 95% within 2.1 ms |
| The whole search with prices and stock, engine on | median 12 ms, 95% within 29 ms |
| The same, database only | median 21 ms, 95% within 29 ms |
| First search while the engine hangs | under 0.8 s, once; the next ones under 0.2 s (`npm run test:search` checks both) |
| Saving a product while the engine is stopped | 19 ms |
| A product saved during an outage is in the index | 57 s after the engine was back, without anybody's help |
