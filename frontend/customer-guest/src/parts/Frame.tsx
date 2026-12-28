import { Mail, MessageCircle, MessagesSquare, Phone } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation, type Location } from 'react-router';
import { Assistant } from '../assistant/Assistant';
import { RepairNews } from '../repair/News';
import { openAssistant } from '../assistant/open';
import { SiteSays } from '../edges/SiteSays';
import { Logo } from '../header/parts';
import { RowHeader } from '../header/Row';
import { shop } from '../lib/api';
import { STORE_CONTACT } from '../lib/contact';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { StoreAsks } from '../said/StoreAsks';
import { InstagramIcon } from './InstagramIcon';
import { FindWindow } from '../seek/FindWindow';

/** Without scrolling: a plain focus moves the page. */
const focusMain = () => document.getElementById('main')?.focus({ preventScroll: true });
/** Every address that the browser itself opens has the key 'default', so one of them would open as far down as the last one was left. */
const placeKey = ({ key, pathname, search }: Location) => (key === 'default' ? pathname + search : key);

export function Frame() {
  const { t } = useLang();
  const { pathname } = useLocation();
  // Another page starts at its beginning for the keyboard and a screen reader too, unless something on it has asked for the focus.
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    if (!document.getElementById('main')?.contains(document.activeElement)) focusMain();
  }, [pathname]);
  return (
    <>
      {/* The address stays the page's own: the part after # of an emailed link is its token. */}
      <a className="skip" href="#main" onClick={(event) => { event.preventDefault(); scrollTo({ top: 0, behavior: 'instant' }); focusMain(); }}>{t('انتقل إلى المحتوى', 'Skip to content')}</a>
      <RowHeader />
      <SiteSays />
      <main id="main" tabIndex={-1} aria-label={t('محتوى الصفحة', 'Page content')}><Outlet /></main>
      <StoreAsks />
      <Footer />
      <Assistant />
      <RepairNews />
      <FindWindow />
      {/* Back returns to the place; a link to the shop opens it at its top, whatever was read there before. */}
      <ScrollRestoration getKey={placeKey} />
    </>
  );
}

function Footer() {
  const { t, lang } = useLang();
  const { data: categories } = useLoad('categories', shop.categories);
  const { email, phone, whatsapp, instagram } = STORE_CONTACT;
  return (
    <footer className="foot">
      <div className="foot-in">
        <div className="foot-brand">
          <Logo size={64} /><p><bdi lang="en" translate="no">Damascene Art</bdi></p><p>{t('منتجات من الخشب والصدف والقيشاني، صُنعت باليد في سوريا.', 'Products of wood, shell and glazed ceramic, made by hand in Syria.')}</p>
          <a href={instagram.href} target="_blank" rel="noreferrer"><InstagramIcon /> <span className="sr">{t('انستغرام:', 'Instagram:')}</span> <bdi dir="ltr">{instagram.text}</bdi></a>
        </div>
        <nav aria-label={t('المنتجات', 'Products')}>
          <h2>{t('المنتجات', 'Products')}</h2>
          <ul data-many={(categories?.length ?? 0) > 7 || undefined}>{categories?.map((one) => <li key={one.id}><Link to={`/shop?category=${one.id}`}>{nameOf(one, lang)}</Link></li>)}<li><Link to="/shop?sold_out=1">{t('منتجات غير متوفرة حالياً', 'Not available right now')}</Link></li></ul>
        </nav>
        <nav aria-label={t('المساعدة', 'Help')}>
          <h2>{t('المساعدة', 'Help')}</h2>
          <ul>
            <li><Link to="/faq">{t('الأسئلة الشائعة', 'FAQ')}</Link></li>
            <li><Link to="/return-policy">{t('سياسة الإرجاع', 'Return Policy')}</Link></li>
            <li><Link to="/privacy">{t('الخصوصية', 'Privacy Policy')}</Link></li>
            <li><Link to="/custom-order">{t('طلب مخصص', 'Custom order')}</Link></li>
            <li><Link to="/repair">{t('رمّم صندوقك', 'Repair your box')}</Link></li>
            <li><Link to="/about">{t('من نحن', 'About us')}</Link></li>
          </ul>
        </nav>
        <nav aria-label={t('تواصل معنا', 'Contact us')}>
          <h2>{t('تواصل معنا', 'Contact us')}</h2>
          <ul className="foot-lines">
            <li><a href={email.href}><Mail aria-hidden /> <bdi dir="ltr">{email.text}</bdi></a></li>
            <li><a href={phone.href}><Phone aria-hidden /> <span className="sr">{t('هاتف:', 'Phone:')}</span> <bdi dir="ltr">{phone.text}</bdi></a></li>
            <li><a href={whatsapp.href} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> <span className="sr">{t('واتساب:', 'WhatsApp:')}</span> <bdi dir="ltr">{whatsapp.text}</bdi></a></li>
            <li><button type="button" onClick={() => openAssistant()}><MessagesSquare aria-hidden /> {t('اسأل المساعد في الموقع', 'Ask the assistant on this site')}</button></li>
            <li><Link to="/contact">{t('اكتب لنا رسالة', 'Write to us')}</Link></li>
            <li><Link to="/branches">{t('فروعنا', 'Our branches')}</Link></li>
          </ul>
        </nav>
      </div>
      <p className="foot-end">© <bdi>{new Date().getFullYear()}</bdi> <bdi lang="en" translate="no">Damascene Art</bdi>{t('، جميع الحقوق محفوظة', ', all rights reserved')}</p>
    </footer>
  );
}
