<?php

/** What a customer reads when a request about a restoration is refused, by its code (App\Exceptions\RestorationRefused). */
return [
    'photo_required' => 'اختر صورة الصندوق أولاً.',
    'photo_too_large' => 'حجم الصورة أكبر من :max ميغابايت. اختر صورة أصغر.',
    'photo_unsupported' => 'تعذّرت قراءة الصورة. الأنواع المقبولة: JPG وPNG وWebP.',
    'photo_too_many_pixels' => 'أبعاد الصورة كبيرة جداً. اختر صورة لا تتجاوز :megapixels ميغابكسل.',
    'mask_required' => 'ارسم مكان الكسر على الصورة أولاً.',
    'mask_unreadable' => 'تعذّرت قراءة الرسم. ارسم مكان الكسر من جديد.',
    'mask_size_mismatch' => 'الرسم لا يطابق أبعاد الصورة. ارسم مكان الكسر على الصورة نفسها.',
    'mask_empty' => 'لا يوجد رسم على الصورة. ارسم مكان الكسر ثم أعد الإرسال.',
    'mask_covers_too_much' => 'المساحة المرسومة أكبر من :percent% من الصورة. ارسم مكان الكسر وحده.',
    'restoration_in_progress' => 'لديك صورة قيد التحضير. يمكنك إرسال صورة أخرى بعد أن تنتهي.',
    'daily_limit_reached' => 'أرسلت اليوم :count صور، وهو الحد اليومي. يمكنك إرسال صور جديدة غداً.',
    'corners_invalid' => 'النقاط لا تحدّد غطاء الصندوق. ضع نقطة على كل زاوية من زواياه: 4 أو 8.',
    'corners_not_expected' => 'هذه الصورة لا تنتظر تحديد الزوايا.',
    'retry_not_possible' => 'لا يمكن إعادة هذه الصورة الآن. الإعادة متاحة عندما يتعذّر التحضير.',
    'note_required' => 'اكتب أين الكسر في الصندوق.',
    'note_too_long' => 'الملاحظة أطول من :max حرف. اختصرها.',
    'request_invalid' => 'تعذّر إرسال الطلب. حدّث الصفحة ثم أعد المحاولة.',
    'restoration_not_finished' => 'هذه الصورة ما زالت قيد التحضير. يمكنك إرسالها للمتجر بعد أن تنتهي.',
    'rate_limited' => 'محاولات كثيرة خلال وقت قصير. انتظر دقيقة ثم أعد المحاولة.',
    'store_busy' => 'المتجر مشغول الآن. أعد المحاولة بعد لحظات.',
    'not_found' => 'لم نجد هذه الصورة.',
];
