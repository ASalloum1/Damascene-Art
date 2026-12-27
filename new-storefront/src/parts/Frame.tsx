import { Mail, Menu, MessageCircle, MessagesSquare, Phone, Search, X } from 'lucide-react';
import { useEffect, useRef, type SyntheticEvent } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router';
import { Assistant } from '../assistant/Assistant';
import { RepairNews } from '../repair/News';
import { openAssistant } from '../assistant/open';
import { SiteSays } from '../edges/SiteSays';
import { choice } from '../header/choice';
import { LidHeader } from '../header/Lid';
import { Account, CartLink, Language, Logo, Theme, useLinks } from '../header/parts';
import { RowHeader } from '../header/Row';
import { SealHeader } from '../header/Seal';
import { ShelfHeader } from '../header/Shelf';
import { shop } from '../lib/api';
import { STORE_CONTACT } from '../lib/contact';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { StoreAsks } from '../said/StoreAsks';

const HEADERS = { a: SealHeader, b: LidHeader, c: ShelfHeader, e: RowHeader, now: TodayHeader };
const Header = HEADERS[choice];

function PhoneMenu() {
  const { t, lang } = useLang();
  const links = useLinks();
  const go = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const { data: categories } = useLoad('categories', shop.categories);
  const { state } = useSession();
  const close = () => dialog.current?.close();
  const find = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const words = String(new FormData(event.currentTarget).get('q')).trim();
    close();
    void go(words ? `/search?q=${encodeURIComponent(words)}` : '/search');
  };
  return (
    <>
      <button className="icon menu-open" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog"><Menu aria-hidden /> <span>{t('القائمة', 'Menu')}</span></button>
      <dialog ref={dialog} className="menu" aria-label={t('القائمة', 'Menu')} onClick={(event) => { if (event.target === dialog.current) close(); }}>
        <div className="menu-in">
          <div className="menu-top"><Theme /><button className="icon word" onClick={close}><X aria-hidden /> {t('إغلاق', 'Close')}</button></div>
          <form className="find" role="search" onSubmit={find}><Search aria-hidden /><label className="sr" htmlFor="menu-find">{t('ابحث في المنتجات', 'Search products')}</label><input id="menu-find" name="q" type="search" enterKeyHint="search" placeholder={t('ابحث في المنتجات', 'Search products')} /></form>
          <nav aria-label={t('أقسام الموقع', 'Site')}>
            {links.map((link) => <Link key={link.to} className="menu-big" to={link.to} onClick={close}>{link.text}</Link>)}
            <div className="menu-kinds">{categories?.map((one) => <Link key={one.id} to={`/shop?category=${one.id}`} onClick={close}>{nameOf(one, lang)}</Link>)}</div>
            <div className="menu-help">
              <a className="outline" href={STORE_CONTACT.whatsapp.href} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> {t('راسلنا على واتساب', 'Message us on WhatsApp')}</a>
              <a className="outline" href={STORE_CONTACT.phone.href}><Phone aria-hidden /> {t('اتصل بنا', 'Call us')} <bdi dir="ltr">{STORE_CONTACT.phone.text}</bdi></a>
              <button type="button" className="outline" onClick={() => { close(); openAssistant(); }}><MessagesSquare aria-hidden /> {t('اسأل المساعد في الموقع', 'Ask the assistant on this site')}</button>
            </div>
            {state !== 'in' && <div className="menu-in-out"><Link className="solid" to="/login" onClick={close}>{t('تسجيل الدخول', 'Sign in')}</Link> <Link className="outline" to="/register" onClick={close}>{t('إنشاء حساب', 'Create account')}</Link></div>}
          </nav>
        </div>
      </dialog>
    </>
  );
}

/** The header as it is without a choice. */
function TodayHeader() {
  const { t } = useLang();
  const links = useLinks();
  const { pathname } = useLocation();
  return (
    <header className="top" data-home={pathname === '/' || undefined}>
      <Link className="brand" to="/" aria-label="Damascene Art"><Logo size={48} /><span lang="en" dir="ltr" translate="no">Damascene Art</span></Link>
      <nav className="wide-only" aria-label={t('أقسام الموقع', 'Site')}>{links.map((link) => <NavLink key={link.to} to={link.to}>{link.text}</NavLink>)}</nav>
      <div className="tools">
        <Link className="icon wide-only" to="/search" aria-label={t('البحث', 'Search')}><Search aria-hidden /></Link>
        <span className="wide-only tools-theme"><Theme /></span>
        <Language />
        <Account />
        <CartLink />
        <PhoneMenu />
      </div>
    </header>
  );
}

/** Without scrolling: a plain focus moves the page. */
const focusMain = () => document.getElementById('main')?.focus({ preventScroll: true });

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
      <Header />
      <SiteSays />
      <main id="main" tabIndex={-1} aria-label={t('محتوى الصفحة', 'Page content')}><Outlet /></main>
      <StoreAsks />
      <Footer />
      <Assistant />
      <RepairNews />
      <ScrollRestoration getKey={(place) => (place.pathname === '/shop' ? place.pathname : `${place.pathname}${place.hash} ${place.key}`)} />
    </>
  );
}

function Footer() {
  const { t, lang } = useLang();
  const { data: categories } = useLoad('categories', shop.categories);
  const { email, phone, whatsapp } = STORE_CONTACT;
  return (
    <footer className="foot">
      <div className="foot-in">
        <div className="foot-brand"><Logo size={64} /><p><bdi lang="en" translate="no">Damascene Art</bdi></p><p>{t('منتجات من الخشب والصدف والقيشاني، صُنعت باليد في سوريا.', 'Products of wood, shell and glazed ceramic, made by hand in Syria.')}</p></div>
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
