<?php

/*
 * What happens to the pieces of the demo shop, by what they are made of (#420), so nobody writes that the
 * wood of a vase is too dark. `arrived` is what a customer finds in the parcel, `unlike` is why a customer
 * does not want a piece that is whole, `accidents` are the ones of a branch with their reason in the
 * app, and `repaired` is what the workshop says when it brings the piece back.
 */
$fell = ['handling_damage', 'سقطت أثناء ترتيب الرف.'];
$pushed = ['in_store_damage', 'أسقطها طفل وهو يتفرّج.'];
$scratched = ['in_store_damage', 'خدش من زجاج الواجهة.'];
$faded = ['other', 'بهت لون الخشب بقرب النافذة.'];
$likeNew = 'رجعت من الورشة كالجديدة.';

$shell = [
    'arrived' => ['خدش طويل على الوجه.', 'انفصلت قطعة صدف في الطريق.'],
    'unlike' => 'لون الخشب أغمق من المتوقع.',
    'accidents' => [$fell, $scratched, $faded, ['handling_damage', 'انفصلت قطعة صدف أثناء التنظيف.']],
    'repaired' => ['لصقت الورشة الصدف ولمّعت الوجه.', $likeNew],
];
$wood = [
    'arrived' => ['خدش طويل على الوجه.', 'انكسرت الحافة في الطريق.'],
    'unlike' => 'لون الخشب أغمق من المتوقع.',
    'accidents' => [$fell, $scratched, $faded],
    'repaired' => ['صقلت الورشة الخشب ولمّعت الوجه.', $likeNew],
];
$ceramic = [
    'arrived' => ['انكسرت الحافة في الطريق.', 'شرخ رفيع من الأسفل.'],
    'unlike' => 'الألوان أفتح من الصورة.',
    'accidents' => [$fell, $pushed, ['handling_damage', 'ظهرت شعرة في القاعدة بعد التنظيف.']],
    'repaired' => ['رمّمت الورشة الحافة، ولا يظهر أثر.', $likeNew],
];
$metal = [
    'arrived' => ['المقبض منثنٍ.', 'خدش طويل على الوجه.'],
    'unlike' => 'اللون أغمق من الصورة.',
    'accidents' => [['handling_damage', 'انثنى المقبض حين سقطت.'], $scratched],
    'repaired' => ['عدّلت الورشة المقبض ولمّعت النحاس.', $likeNew],
];
$furniture = [
    ...$shell,
    'accidents' => [$scratched, $faded, ['in_store_damage', 'حلقة كوب ساخن على الوجه.']],
];
$small = [
    'arrived' => ['وصلت والحلقة مكسورة.'],
    'unlike' => 'أصغر من المتوقع.',
    'accidents' => [['in_store_damage', 'انكسرت الحلقة أثناء العرض.']],
    'repaired' => ['بدّلت الورشة الحلقة.'],
];

return [
    'shell-boxes' => $shell, 'shell-trays' => $shell, 'bags' => $shell, 'backgammon' => $shell, 'tables' => $furniture, 'mirrors' => $shell,
    'mosaic-boxes' => $wood, 'mosaic-trays' => $wood,
    'vases' => $ceramic, 'cups' => $ceramic,
    'brass' => $metal,
    'keychains' => $small,
];
