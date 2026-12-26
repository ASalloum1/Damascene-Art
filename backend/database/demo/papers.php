<?php

/*
 * What the branches and the management of the demo shop pay for (#420). Every workshop and shop is
 * invented. An amount is chosen between the two figures, in dollars.
 */
return [
    'branch_expenses' => [
        ['supplies', 'أكياس وورق تغليف', 18, 45],
        ['supplies', 'علب كرتون للصناديق الكبيرة', 25, 60],
        ['supplies', 'أقمشة وملمّع للخشب', 8, 20],
        ['supplies', 'رولات لطابعة الفواتير ولصاقات أسعار', 6, 15],
        ['supplies', 'شرائط وبطاقات للهدايا', 10, 25],
        ['transport', 'أجرة سيارة لنقل البضاعة من المستودع', 10, 30],
        ['transport', 'توصيل صندوق كبير إلى فندق العميل', 5, 12],
        ['staff', 'ضيافة الموظفين: شاي وقهوة', 8, 18],
        ['staff', 'بدل دوام إضافي لموظف المبيعات', 20, 45],
        ['misc', 'صيانة إنارة الواجهة', 15, 60],
        ['misc', 'اشتراك الإنترنت', 12, 20],
        ['misc', 'تنظيف سجاد الفرع', 10, 25],
        ['misc', 'فاتورة الكهرباء', 18, 40],
        ['misc', 'وقود المولدة', 15, 35],
    ],

    'online_expenses' => [
        ['supplies', 'صناديق شحن وحشوة حماية', 25, 60],
        ['supplies', 'أشرطة لاصقة ولصاقات «قابل للكسر»', 6, 15],
        ['transport', 'نقل الطرود إلى مكتب الشحن', 8, 20],
    ],

    // The admin puts these right: an amount with a digit too many, and a payment that was written down twice.
    'expense_corrections' => [
        'wrong' => 'كُتب المبلغ برقم زائد، والإيصال أمامي.',
        'twice' => 'سُجّل المصروف نفسه مرتين.',
    ],

    /*
     * Workshops that sell a branch some pieces directly: a few of one product each time, from these categories.
     * The branch asks the admin to add them to its stock.
     */
    'workshops' => [
        ['ورشة الياسمين للتطعيم بالصدف', ['shell-boxes', 'shell-trays']],
        ['ورشة باب توما للحفر على الخشب', ['shell-boxes', 'bags']],
        ['ورشة الفيحاء للموزاييك', ['mosaic-boxes', 'mosaic-trays']],
        ['ورشة بردى للقيشاني', ['vases', 'cups']],
        ['محترف الأموي للنحاس', ['brass']],
        ['مشغل حارة الورد للمرايا', ['mirrors', 'keychains']],
    ],

    // Shops that sell a branch what it needs to work.
    'suppliers' => [
        ['معمل قاسيون لعلب الهدايا', '40 علبة هدايا مبطّنة.', 90, 220],
        ['مطبعة الشام الحديثة', '500 كيس عليها شعار المتجر.', 60, 140],
        ['نجارة أبو كرم', 'رفوف خشب للواجهة وتركيبها.', 80, 210],
        ['كهرباء النور', '12 لمبة عرض وأسلاك.', 45, 120],
        ['زجاج المدينة', 'لوح زجاج لطاولة العرض.', 50, 130],
        ['شركة الأمان للتكييف', 'صيانة المكيّف وتعبئة الغاز.', 40, 95],
    ],

    'invoice_notes' => [
        'اتفقنا على دفع الباقي بعد بيع نصف البضاعة.',
        'طلب صاحب الورشة الدفع نقداً في الفرع.',
        'أرسلنا له صورة عن الفاتورة.',
        'الدفعة الثانية بعد العاشر من الشهر.',
        'وعدنا بحسم على الطلبية القادمة.',
    ],

    'invoice_discounts' => [
        'حسم على الكمية.',
        'حسم عن قطعة فيها خدش بسيط.',
        'حسم الدفع النقدي.',
    ],

    'invoice_holds' => [
        'ننتظر فاتورة مختومة من الورشة.',
        'العدد في الفاتورة أكبر مما وصل، نراجعه مع الورشة.',
        'قطعة تحتاج تلميعاً، أعدناها إلى الورشة.',
    ],

    'invoice_extra' => 'زيادة عن الفاتورة: أجرة النقل علينا.',

    'invoice_corrections' => [
        'payment' => 'المبلغ المدفوع أكبر مما كُتب، راجعت الوصل مع المدير.',
        'discount' => 'الحسم المتفق عليه أقل مما سُجّل.',
        'note' => 'توضيح الملاحظة بعد الاتصال بالورشة.',
        'note_added' => ' اتصلنا به وأكّد ذلك.',
    ],

    // The salaries of each full month of the story, in dollars: the staff grew with the shop.
    'salaries' => [1400, 1400, 1400, 1650, 1650, 1650, 1900, 1900, 2100, 2350, 2350, 2350],

    'management_spending' => [
        ['general_admin', 'إيجار المستودع المركزي.', 450, 450],
        ['general_admin', 'محاسب ورسوم.', 160, 220],
        ['other', 'تصوير منتجات جديدة للموقع.', 80, 160],
    ],
];
