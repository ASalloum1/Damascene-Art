import { Link, useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';

// Pages outside this prototype. Each says so, and what the page will be for.
const PAGES: Record<string, [string, string, string, string]> = {
  '/custom': ['قطعة على طلبك', 'Made for you', 'هنا يصف العميل القطعة التي يريدها ويرسل صورة لها، ثم نتفق على السعر.', 'Here a customer describes the piece they want and sends a photo of it, and then we agree on the price.'],
  '/your-room': ['القطعة في غرفتك', 'The piece in your room', 'هنا يرفع العميل صورة غرفته ويرى القطعة فيها.', 'Here a customer uploads a photo of their room and sees the piece in it.'],
  '/branches': ['الفروع', 'Branches', 'هنا عناوين الفروع وأوقاتها على الخريطة.', 'Here are the branches, their hours and a map.'],
  '/contact': ['تواصل معنا', 'Contact us', 'هنا يكتب العميل رسالة إلى فريق المتجر.', 'Here a customer writes to the team of the shop.'],
  '/care': ['العناية بالقطع', 'Caring for a piece', 'هنا طريقة العناية بالخشب والصدف والقيشاني.', 'Here is how to care for wood, shell and glazed ceramic.'],
  '/checkout': ['إتمام الطلب', 'Check out', 'هنا يختار العميل العنوان ويؤكد الطلب، ويدفع عند الاستلام.', 'Here a customer chooses the address and confirms the order, and pays on delivery.'],
  '/account': ['حسابي', 'My account', 'هنا بيانات العميل وعناوينه.', 'Here are the details and addresses of the customer.'],
  '/orders': ['طلباتي', 'My orders', 'هنا طلبات العميل ومكان كل طلب.', 'Here are the orders of the customer and where each one is.'],
  '/register': ['حساب جديد', 'New account', 'هنا ينشئ العميل حسابه.', 'Here a customer creates an account.'],
  '/forgot-password': ['كلمة مرور جديدة', 'A new password', 'هنا يطلب العميل رابطاً لتغيير كلمة المرور.', 'Here a customer asks for a link to change the password.'],
};

export function NotBuilt() {
  const { t } = useLang();
  const { pathname } = useLocation();
  const page = PAGES[pathname];
  useTitle(page ? t(page[0], page[1]) : t('لا توجد صفحة هنا', 'No page here'));
  return (
    <div className="plain ground">
      <h1>{page ? t(page[0], page[1]) : t('لا توجد صفحة هنا', 'No page here')}</h1>
      <p>{page ? t(page[2], page[3]) : t('الرابط غير صحيح، أو أن الصفحة نُقلت.', 'The link is wrong, or the page has moved.')}</p>
      {page && <p>{t('هذه الصفحة ليست جزءاً من هذا النموذج بعد.', 'This page is not part of this prototype yet.')}</p>}
      <div className="plain-links"><Link className="solid" to="/shop">{t('إلى المتجر', 'To the shop')}</Link> <Link className="outline" to="/">{t('إلى المرآة', 'To the mirror')}</Link></div>
    </div>
  );
}
