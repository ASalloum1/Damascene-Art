import { LogOut, Menu, Moon, Search, ShoppingBag, Sun, User, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { shop } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { swapTheme, useDark } from '../lib/theme';

function Logo({ size }: { size: 48 | 64 }) {
  const dark = useDark();
  const kind = dark ? 'dark' : 'plain';
  return <img src={`/logo/${kind}-${size}@1x.png`} srcSet={[1, 2, 3].map((x) => `/logo/${kind}-${size}@${x}x.png ${x}x`).join(', ')} width={Math.round(size * 1.1)} height={Math.round(size * 1.1)} alt="" />;
}

function Controls() {
  const { t, lang, swap } = useLang();
  const dark = useDark();
  return (
    <>
      <button className="icon" onClick={swapTheme} aria-label={dark ? t('الوضع الفاتح', 'Light theme') : t('الوضع الداكن', 'Dark theme')}>{dark ? <Sun aria-hidden /> : <Moon aria-hidden />}</button>
      <button className="icon word" onClick={swap} lang={lang === 'ar' ? 'en' : 'ar'} aria-label={lang === 'ar' ? 'English' : 'العربية'}>{lang === 'ar' ? 'EN' : 'ع'}</button>
    </>
  );
}

function Account() {
  const { t } = useLang();
  const { state, user, signOut } = useSession();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('focusin', away); document.removeEventListener('keydown', key); };
  }, [open]);
  if (state !== 'in' || !user) return <Link className="icon" to="/sign-in" state={{ from: pathname }} aria-label={t('تسجيل الدخول', 'Sign in')}><User aria-hidden /></Link>;
  return (
    <div className="account" ref={box}>
      <button className="icon named" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((was) => !was)}><User aria-hidden /><bdi>{user.first_name}</bdi></button>
      {open && (
        <div className="account-menu">
          <Link to="/account" onClick={() => setOpen(false)}>{t('حسابي', 'My account')}</Link>
          <Link to="/orders" onClick={() => setOpen(false)}>{t('طلباتي', 'My orders')}</Link>
          <button onClick={() => { setOpen(false); void signOut(); }}><LogOut aria-hidden /> {t('تسجيل الخروج', 'Sign out')}</button>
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
    { to: '/custom', text: t('طلب مخصص', 'Custom order') },
    { to: '/your-room', text: t('المنتج في غرفتك', 'In your room') },
    { to: '/branches', text: t('الفروع', 'Branches') },
  ];
};

function PhoneMenu() {
  const { t, lang } = useLang();
  const links = useLinks();
  const dialog = useRef<HTMLDialogElement>(null);
  const { data: categories } = useLoad('categories', shop.categories);
  const { state } = useSession();
  const close = () => dialog.current?.close();
  return (
    <>
      <button className="icon phone-only" onClick={() => dialog.current?.showModal()} aria-label={t('القائمة', 'Menu')} aria-haspopup="dialog"><Menu aria-hidden /></button>
      <dialog ref={dialog} className="menu" aria-label={t('القائمة', 'Menu')} onClick={(event) => { if (event.target === dialog.current) close(); }}>
        <div className="menu-in">
          <div className="menu-top"><Controls /><button className="icon" onClick={close} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button></div>
          <nav>
            {links.map((link) => <Link key={link.to} className="menu-big" to={link.to} onClick={close}>{link.text}</Link>)}
            <div className="menu-kinds">{categories?.map((one) => <Link key={one.id} to={`/shop?category=${one.id}`} onClick={close}>{nameOf(one, lang)}</Link>)}</div>
            {state !== 'in' && <Link className="solid" to="/sign-in" onClick={close}>{t('تسجيل الدخول', 'Sign in')}</Link>}
          </nav>
        </div>
      </dialog>
    </>
  );
}

export function Frame() {
  const { t } = useLang();
  const links = useLinks();
  const { pathname } = useLocation();
  return (
    <>
      <a className="skip" href="#main">{t('إلى المحتوى', 'Skip to content')}</a>
      <header className="top" data-home={pathname === '/' || undefined}>
        <Link className="brand" to="/" aria-label="Damascene Art"><Logo size={48} /><span lang="en" dir="ltr" translate="no">Damascene Art</span></Link>
        <nav className="wide-only" aria-label={t('أقسام الموقع', 'Site')}>{links.map((link) => <NavLink key={link.to} to={link.to}>{link.text}</NavLink>)}</nav>
        <div className="tools">
          <Link className="icon wide-only" to="/shop?find=1" aria-label={t('ابحث في المتجر', 'Search the shop')}><Search aria-hidden /></Link>
          <span className="wide-only tools-pair"><Controls /></span>
          <Account />
          <CartLink />
          <PhoneMenu />
        </div>
      </header>
      <main id="main" tabIndex={-1}><Outlet /></main>
      <Footer />
      <ScrollRestoration getKey={(place) => (place.pathname === '/shop' ? place.pathname : `${place.pathname} ${place.key}`)} />
    </>
  );
}

function Footer() {
  const { t, lang } = useLang();
  const { data: branches } = useLoad('branches', shop.branches);
  const { data: categories } = useLoad('categories', shop.categories);
  return (
    <footer className="foot">
      <div className="foot-in">
        <div className="foot-brand"><Logo size={64} /><p><bdi lang="en" translate="no">Damascene Art</bdi></p><p>{t('منتجات من الخشب والصدف والقيشاني، صُنعت باليد في سوريا.', 'Products of wood, shell and glazed ceramic, made by hand in Syria.')}</p></div>
        <nav aria-label={t('المنتجات', 'Products')}>
          <h2>{t('المنتجات', 'Products')}</h2>
          <ul data-many={(categories?.length ?? 0) > 7 || undefined}>{categories?.map((one) => <li key={one.id}><Link to={`/shop?category=${one.id}`}>{nameOf(one, lang)}</Link></li>)}<li><Link to="/shop?sold-out=1">{t('منتجات غير متوفرة حالياً', 'Not available right now')}</Link></li></ul>
        </nav>
        <nav aria-label={t('المساعدة', 'Help')}>
          <h2>{t('المساعدة', 'Help')}</h2>
          <ul><li><Link to="/contact">{t('تواصل معنا', 'Contact us')}</Link></li><li><Link to="/custom">{t('طلب مخصص', 'Custom order')}</Link></li><li><Link to="/care">{t('العناية بالمنتجات', 'Product care')}</Link></li></ul>
        </nav>
        <div>
          <h2>{t('الفروع', 'Branches')}</h2>
          <ul>{branches?.slice(0, 4).map((one) => <li key={one.id}><strong>{nameOf(one, lang)}</strong> <span>{(lang === 'en' && one.english_address) || one.address}</span></li>)}</ul>
        </div>
      </div>
    </footer>
  );
}
