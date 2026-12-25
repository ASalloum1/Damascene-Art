// The words where the site itself is at an end: an address that leads nowhere, no connection, a session that is over, a page that waits or fails.
export const EDGE_COPY = {
  ar: {
    missing: {
      page: { tab: 'الصفحة غير موجودة (404)', title: 'لا توجد صفحة هنا', line: 'الرابط غير صحيح، أو أن الصفحة نُقلت.' },
      product: { tab: 'المنتج غير موجود (404)', title: 'لم نجد هذا المنتج', line: 'ربما لم يعد معروضاً. اختر منتجاً آخر من المتجر، أو اسألنا عنه.' },
      category: { tab: 'الفئة غير موجودة (404)', title: 'لم نجد هذه الفئة', line: 'ربما لم تعد موجودة. تجد كل المنتجات في المتجر.' },
    },
    failed: {
      offline: { title: 'لا يوجد اتصال بالإنترنت', line: 'تحقّق من اتصالك. تُفتح الصفحة وحدها عند عودته.' },
      unreachable: { title: 'لم تصل الصفحة', line: 'ربما كان الاتصال بطيئاً. أعد المحاولة.' },
      broken: { title: 'تعذّر عرض هذه الصفحة', line: 'حدث خطأ من جهتنا. أعد المحاولة، وإن تكرّر فأخبرنا.' },
    },
    retry: 'إعادة المحاولة',
    shop: 'تسوّق المنتجات',
    home: 'الصفحة الرئيسية',
    back: 'ارجع إلى الصفحة السابقة',
    waiting: 'جارٍ فتح الصفحة…',
    waitingLong: 'يستغرق فتح الصفحة وقتاً أطول من المعتاد. ربما كان الاتصال بطيئاً.',
    offline: 'لا يوجد اتصال بالإنترنت. قد لا يكون ما تراه محدّثاً، ولن يُرسل شيء قبل عودة الاتصال.',
    online: 'عاد الاتصال بالإنترنت.',
    ended: 'لم تعد مسجّل الدخول. ادخل من جديد لتتابع من حيث توقفت.',
    session: { checking: 'جارٍ التحقق من الجلسة…', unavailable: 'تعذّر التحقق من الجلسة، أعد المحاولة.' },
  },
  en: {
    missing: {
      page: { tab: 'Page Not Found (404)', title: 'No page here', line: 'The link is wrong, or the page has moved.' },
      product: { tab: 'Product Not Found (404)', title: 'We could not find this product', line: 'It may no longer be on show. Choose another one in the shop, or ask us about it.' },
      category: { tab: 'Category Not Found (404)', title: 'We could not find this category', line: 'It may no longer be here. All products are in the shop.' },
    },
    failed: {
      offline: { title: 'You are not connected to the internet', line: 'Check your connection. The page opens by itself when it is back.' },
      unreachable: { title: 'The page did not arrive', line: 'The connection may be slow. Try again.' },
      broken: { title: 'This page could not be shown', line: 'Something went wrong on our side. Try again, and if it happens again, tell us.' },
    },
    retry: 'Try again',
    shop: 'Shop the products',
    home: 'Home page',
    back: 'Go back to the page before',
    waiting: 'Opening the page…',
    waitingLong: 'The page takes longer than usual to open. The connection may be slow.',
    offline: 'You are not connected to the internet. What you see may be old, and nothing is sent until the connection is back.',
    online: 'You are connected to the internet again.',
    ended: 'You are no longer signed in. Sign in again to go on where you were.',
    session: { checking: 'Checking your session…', unavailable: 'Could not verify your session. Try again.' },
  },
};
