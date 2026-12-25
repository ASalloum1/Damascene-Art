import { LogOut, Mail, Menu, MessageCircle, MessagesSquare, Moon, Phone, Search, ShoppingBag, Sun, User, X } from 'lucide-react';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router';
import { Assistant } from '../assistant/Assistant';
import { RepairNews } from '../repair/News';
import { openAssistant } from '../assistant/open';
import { SiteSays } from '../edges/SiteSays';
import { photo, shop } from '../lib/api';
import { STORE_CONTACT } from '../lib/contact';
import { useDropDown } from '../lib/dropdown';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { useSignOut } from '../lib/sign-out';
import { swapTheme, useDark } from '../lib/theme';
import { StoreAsks } from '../said/StoreAsks';

function Logo({ size }: { size: 48 | 64 }) {
  const dark = useDark();
  const kind = dark ? 'dark' : 'plain';
  return <img src={`/logo/${kind}-${size}@1x.png`} srcSet={[1, 2, 3].map((x) => `/logo/${kind}-${size}@${x}x.png ${x}x`).join(', ')} width={Math.round(size * 1.1)} height={Math.round(size * 1.1)} alt="" />;
}

function Theme() {
  const { t } = useLang();
  const dark = useDark();
  return <button className="icon" onClick={swapTheme} aria-label={dark ? t('الوضع الفاتح', 'Light theme') : t('الوضع الداكن', 'Dark theme')}>{dark ? <Sun aria-hidden /> : <Moon aria-hidden />}</button>;
}

/** The other language, in its own letters. It stays in sight on every screen. */
function Language() {
  const { lang, swap } = useLang();
  return <button className="icon word" onClick={swap} lang={lang === 'ar' ? 'en' : 'ar'}>{lang === 'ar' ? <><span aria-hidden="true">EN</span><span className="sr">English</span></> : <><span aria-hidden="true">ع</span><span className="sr">العربية</span></>}</button>;
}

/** The customer's own photo. Without one, or when it does not load, the icon stays. */
function Face({ url }: { url: string | null | undefined }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!url || broken === url) return <User aria-hidden />;
  return <img className="face" src={photo(url)} alt="" width={30} height={30} onError={() => setBroken(url)} />;
}

function Account() {
  const { t } = useLang();
  const { state, user, signingOut } = useSession();
  const { pathname, search } = useLocation();
  const { box, open, setOpen } = useDropDown<HTMLDivElement>();
  const signOut = useSignOut();
  if (state !== 'in' || !user) return <Link className="icon" to="/login" state={{ from: `${pathname}${search}` }} aria-label={t('تسجيل الدخول', 'Sign in')}><User aria-hidden /></Link>;
  const close = () => setOpen(false);
  return (
    <div className="account" ref={box}>
      <button className="icon named" aria-expanded={open} aria-controls="account-menu" onClick={() => setOpen((was) => !was)}><Face url={user.profile_photo_url} /><span className="sr">{t('حسابي:', 'My account:')}</span> <bdi>{user.first_name}</bdi></button>
      {open && (
        <div className="account-menu" id="account-menu">
          <Link to="/account" onClick={close}>{t('حسابي', 'My account')}</Link>
          <Link to="/orders" onClick={close}>{t('طلباتي', 'My orders')}</Link>
          <Link to="/wishlist" onClick={close}>{t('المفضلة', 'Wishlist')}</Link>
          <Link to="/addresses" onClick={close}>{t('عناويني', 'My addresses')}</Link>
          <button onClick={() => { close(); void signOut(); }} disabled={signingOut}><LogOut aria-hidden /> {signingOut ? t('جارٍ تسجيل الخروج…', 'Signing out…') : t('تسجيل الخروج', 'Sign out')}</button>
        </div>
      )}
    </div>
  );
}

export function CartLink() {
  const { t } = useLang();
  const { cart } = useSession();
  const count = cart?.items_count ?? 0;
  return (
    <Link className="icon cart-link" to="/cart" aria-label={count ? t(`السلة، فيها ${count}`, `Cart, ${count} in it`) : t('السلة', 'Cart')}>
      <ShoppingBag aria-hidden />{count > 0 && <b key={count} aria-hidden="true">{count}</b>}
    </Link>
  );
}

const useLinks = () => {
  const { t } = useLang();
  return [
    { to: '/shop', text: t('المتجر', 'Shop') },
    { to: '/custom-order', text: t('طلب مخصص', 'Custom order') },
    { to: '/repair', text: t('الترميم', 'Repair') },
    { to: '/scene-editor', text: t('المنتج في غرفتك', 'In your room') },
    { to: '/branches', text: t('الفروع', 'Branches') },
    { to: '/about', text: t('من نحن', 'About us') },
    { to: '/contact', text: t('تواصل معنا', 'Contact us') },
  ];
};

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

/** Without scrolling: a plain focus moves the page. */
const focusMain = () => document.getElementById('main')?.focus({ preventScroll: true });

export function Frame() {
  const { t } = useLang();
  const links = useLinks();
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
