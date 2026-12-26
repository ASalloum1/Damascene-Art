<?php

/*
 * What is said about the cash of the demo shop (#420): why a count did not fit, and the treasury
 * movements that were wrong and were taken back.
 */
return [
    'short' => [
        'خطأ في إعادة الباقي لعميل، راجعناه مع الموظف.',
        'دُفعت أجرة توصيل من الصندوق ولم تُسجَّل.',
        'فرق صغير في الفكة، والفواتير مطابقة.',
    ],
    'over' => [
        'عميل ترك الباقي ولم يعد لأخذه.',
        'ورقة نقد من يوم سابق كانت تحت الدرج.',
    ],

    // In days before the last one. Each is taken back on the same day or the next one.
    'taken_back' => [
        ['days_ago' => 301, 'what' => 'withdrawal', 'place' => 'salihiyah', 'reason' => 'سُجّل السحب على فرع الصالحية وهو من فرع الحميدية.'],
        ['days_ago' => 219, 'what' => 'funding', 'place' => 'online', 'reason' => 'سُجّل التمويل مرتين.'],
        ['days_ago' => 151, 'what' => 'spending', 'reason' => 'فاتورة المحاسب مدفوعة من الشهر الماضي.'],
        ['days_ago' => 97, 'what' => 'deposit', 'reason' => 'المبلغ المودع 1000 وليس 10000، نسجله من جديد.'],
        ['days_ago' => 26, 'what' => 'settlement', 'place' => 'hamidiyah', 'reason' => 'وجدنا الفاتورة الناقصة، والجرد كان صحيحاً.'],
        ['days_ago' => 5, 'what' => 'withdrawal', 'place' => 'bab-sharqi', 'reason' => 'تأجل السحب إلى نهاية الأسبوع، والمبلغ بقي في الفرع.'],
    ],

    // Once a year a branch hands over everything it has, after a count, and starts with a new float the next morning.
    'emptied' => ['days_ago' => 178, 'note' => 'جرد نصف السنة: سُلّم كامل الصندوق.', 'float' => 'رصيد جديد بعد جرد نصف السنة.'],
];
