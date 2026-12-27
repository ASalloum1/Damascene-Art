import '../styles/header-parts.css';
import { Camera, Languages, LogOut, MessageCircle, Moon, Phone, Search, ShoppingBag, Sun, User, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { photo, shop } from '../lib/api';
import { STORE_CONTACT } from '../lib/contact';
import { useDropDown } from '../lib/dropdown';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { useSignOut } from '../lib/sign-out';
import { swapTheme, useDark } from '../lib/theme';

/** `on`: the ground it lies on. Left out, it follows the theme. */
export function Logo({ size, on }: { size: 48 | 64 | 96; on?: 'dark' }) {
  const dark = useDark();
  const kind = on ?? (dark ? 'dark' : 'plain');
  return <img src={`/logo/${kind}-${size}@1x.png`} srcSet={[1, 2, 3].map((x) => `/logo/${kind}-${size}@${x}x.png ${x}x`).join(', ')} width={Math.round(size * 1.1)} height={Math.round(size * 1.1)} alt="" />;
}

export const Name = () => <span lang="en" dir="ltr" translate="no">Damascene Art</span>;

export function Theme() {
  const { t } = useLang();
  const dark = useDark();
  return <button className="icon" onClick={swapTheme} aria-label={dark ? t('الوضع الفاتح', 'Light theme') : t('الوضع الداكن', 'Dark theme')}>{dark ? <Sun aria-hidden /> : <Moon aria-hidden />}</button>;
}

/** The other language, in its own letters. */
export function Language() {
  const { lang, swap } = useLang();
  return <button className="icon word" onClick={swap} lang={lang === 'ar' ? 'en' : 'ar'}>{lang === 'ar' ? <><span aria-hidden="true">EN</span><span className="sr">English</span></> : <><span aria-hidden="true">ع</span><span className="sr">العربية</span></>}</button>;
}

/** Language and theme with their words, for a menu. `sign`: the drawing beside the language. */
export function Settings({ sign: Sign = Languages }: { sign?: LucideIcon }) {
  const { lang, swap, t } = useLang();
  const dark = useDark();
  return (
    <div className="hd-settings">
      <button type="button" className="quiet" onClick={swap} lang={lang === 'ar' ? 'en' : 'ar'}><Sign aria-hidden /> {lang === 'ar' ? 'English' : 'العربية'}</button>
      <button type="button" className="quiet" onClick={swapTheme}>{dark ? <Sun aria-hidden /> : <Moon aria-hidden />} {dark ? t('الوضع الفاتح', 'Light theme') : t('الوضع الداكن', 'Dark theme')}</button>
    </div>
  );
}

/** The customer's own photo. Without one, or when it does not load, the icon stays. */
export function Face({ url }: { url: string | null | undefined }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!url || broken === url) return <User aria-hidden />;
  return <img className="face" src={photo(url)} alt="" width={30} height={30} onError={() => setBroken(url)} />;
}

export const useAccountLinks = () => {
  const { t } = useLang();
  return [
    { to: '/account', text: t('حسابي', 'My account') },
    { to: '/orders', text: t('طلباتي', 'My orders') },
    { to: '/wishlist', text: t('المفضلة', 'Wishlist') },
    { to: '/addresses', text: t('عناويني', 'My addresses') },
  ];
};

function SignOut({ onPress, className }: { onPress: () => void; className?: string }) {
  const { t } = useLang();
  const { signingOut } = useSession();
  const signOut = useSignOut();
  return <button type="button" className={className} onClick={() => { onPress(); void signOut(); }} disabled={signingOut}><LogOut aria-hidden /> {signingOut ? t('جارٍ تسجيل الخروج…', 'Signing out…') : t('تسجيل الخروج', 'Sign out')}</button>;
}

/** Sign in, or the customer's own menu. With `word` it says in letters what it is. */
export function Account({ className = 'icon', word }: { className?: string; word?: boolean }) {
  const { t } = useLang();
  const { state, user } = useSession();
  const { pathname, search } = useLocation();
  const { box, open, setOpen } = useDropDown<HTMLDivElement>();
  const links = useAccountLinks();
  if (state !== 'in' || !user) return <Link className={className} to="/login" state={{ from: `${pathname}${search}` }} aria-label={t('تسجيل الدخول', 'Sign in')}><User aria-hidden />{word && <small>{t('دخول', 'Sign in')}</small>}</Link>;
  const close = () => setOpen(false);
  return (
    <div className="account" ref={box}>
      <button className={`${className} named`} aria-expanded={open} aria-controls="account-menu" aria-label={t(`حسابي: ${user.first_name}`, `My account: ${user.first_name}`)} onClick={() => setOpen((was) => !was)}>
        <Face url={user.profile_photo_url} /> {word ? <small><bdi>{user.first_name}</bdi></small> : <bdi>{user.first_name}</bdi>}
      </button>
      {open && (
        <div className="account-menu" id="account-menu">
          {links.map((link) => <Link key={link.to} to={link.to} onClick={close}>{link.text}</Link>)}
          <SignOut onPress={close} />
        </div>
      )}
    </div>
  );
}

export function CartLink({ className = 'icon', word }: { className?: string; word?: boolean }) {
  const { t } = useLang();
  const { cart } = useSession();
  const count = cart?.items_count ?? 0;
  return (
    <Link className={`${className} cart-link`} to="/cart" aria-label={count ? t(`السلة، فيها ${count}`, `Cart, ${count} in it`) : t('السلة', 'Cart')}>
      <span className="hd-bag"><ShoppingBag aria-hidden />{count > 0 && <b key={count} aria-hidden="true">{count}</b>}</span>{word && <small>{t('السلة', 'Cart')}</small>}
    </Link>
  );
}

/** The sections of the site: first what one can do here, then who we are. */
export const useLinks = () => {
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

/** Search by words, or by a photo. */
export function Find({ id, onGo }: { id: string; onGo?: () => void }) {
  const { t } = useLang();
  const go = useNavigate();
  const find = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const words = String(new FormData(event.currentTarget).get('q')).trim();
    onGo?.();
    void go(words ? `/search?q=${encodeURIComponent(words)}` : '/search');
  };
  return (
    <form className="find" role="search" onSubmit={find}>
      <Search aria-hidden /><label className="sr" htmlFor={id}>{t('ابحث في المنتجات', 'Search products')}</label>
      <input id={id} name="q" type="search" enterKeyHint="search" placeholder={t('ابحث في المنتجات', 'Search products')} />
      <Link className="hd-camera" to="/visual-search" onClick={onGo} aria-label={t('ابحث بصورة', 'Search with a photo')} title={t('ابحث بصورة', 'Search with a photo')}><Camera aria-hidden /></Link>
    </form>
  );
}

/** A menu over the whole screen. It closes with Escape, on every way to another page and on Back, and gives the focus back to its button. */
export function useMenu() {
  const dialog = useRef<HTMLDialogElement>(null);
  const { key } = useLocation();
  useEffect(() => { dialog.current?.close(); }, [key]);
  // The dialog itself takes the first focus, so no button inside looks chosen.
  const open = () => { dialog.current?.showModal(); dialog.current?.focus({ preventScroll: true }); };
  return { dialog, open, close: () => dialog.current?.close() };
}

export function MenuSheet({ dialog, className, children }: { dialog: RefObject<HTMLDialogElement | null>; className: string; children: ReactNode }) {
  const { t } = useLang();
  return <dialog ref={dialog} tabIndex={-1} className={`hd-sheet ${className}`} aria-label={t('القائمة', 'Menu')} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>{children}</dialog>;
}

export function CloseMenu({ onPress }: { onPress: () => void }) {
  const { t } = useLang();
  return <button type="button" className="icon word hd-close" onClick={onPress}><X aria-hidden /> {t('إغلاق', 'Close')}</button>;
}

/** A heading in the middle, with a line at both sides. */
export const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="hd-part"><div className="hd-title"><h2>{title}</h2></div>{children}</section>;

export function MenuAccount({ onPress }: { onPress: () => void }) {
  const { t } = useLang();
  const { state, user } = useSession();
  const { pathname, search } = useLocation();
  const links = useAccountLinks();
  if (state !== 'in' || !user) {
    const from = { from: `${pathname}${search}` };
    return <div className="hd-in-out"><Link className="solid" to="/login" state={from} onClick={onPress}>{t('تسجيل الدخول', 'Sign in')}</Link><Link className="outline" to="/register" state={from} onClick={onPress}>{t('إنشاء حساب', 'Create account')}</Link></div>;
  }
  return (
    <Part title={t(`أهلاً ${user.first_name}`, `Hello ${user.first_name}`)}>
      <div className="hd-mine">{links.map((link) => <Link key={link.to} className="quiet" to={link.to} onClick={onPress}>{link.text}</Link>)}</div>
      <SignOut className="hd-out" onPress={onPress} />
    </Part>
  );
}

export function MenuKinds({ onPress }: { onPress: () => void }) {
  const { t, lang } = useLang();
  const { data } = useLoad('categories', shop.categories);
  if (!data?.length) return null;
  return <Part title={t('التصنيفات', 'Categories')}><div className="hd-kinds">{data.map((one) => <Link key={one.id} to={`/shop?category=${one.id}`} onClick={onPress}>{nameOf(one, lang)}</Link>)}</div></Part>;
}

export function MenuHelp() {
  const { t } = useLang();
  return (
    <Part title={t('تحتاج مساعدة؟', 'Need help?')}>
      <div className="hd-pair">
        <a className="outline" href={STORE_CONTACT.whatsapp.href} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> {t('واتساب', 'WhatsApp')}</a>
        <a className="outline" href={STORE_CONTACT.phone.href}><Phone aria-hidden /> {t('اتصل بنا', 'Call us')}</a>
      </div>
    </Part>
  );
}
