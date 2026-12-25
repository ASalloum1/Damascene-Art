import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';

/** An address that leads nowhere, and a product, a category or an order that is not there (any more). */
export function NotFound() {
  const { t } = useLang();
  useTitle(t('الصفحة غير موجودة (404)', 'Page Not Found (404)'));
  return (
    <div className="plain">
      <h1>{t('لا توجد صفحة هنا', 'No page here')}</h1>
      <p>{t('الرابط غير صحيح، أو أن الصفحة نُقلت.', 'The link is wrong, or the page has moved.')}</p>
      <div className="plain-links"><Link className="solid" to="/shop">{t('إلى المتجر', 'To the shop')}</Link> <Link className="outline" to="/">{t('إلى المرآة', 'To the mirror')}</Link></div>
    </div>
  );
}
