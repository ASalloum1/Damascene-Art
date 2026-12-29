import '../styles/header-parts.css';
import { Camera, Globe, LogOut, MessageCircle, MessagesSquare, Moon, Phone, Search, ShoppingBag, Sun, User } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { openAssistant } from '../assistant/open';
import { searchPage } from '../find/open';
import { photo, shop } from '../lib/api';
import { STORE_CONTACT } from '../lib/contact';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { choosesProduct, wayIn, WITH_YOUR_NAME } from '../lib/places';
import { useSession } from '../lib/session';
import { useSignOut } from '../lib/sign-out';
import { swapTheme, useDark } from '../lib/theme';

/** `on`: the ground it lies on. Left out, it follows the theme. Paper stays light in the dark theme. */
export function Logo({ size, on }: { size: 48 | 64 | 96; on?: 'dark' | 'paper' }) {
  const dark = useDark();
  const kind = (on ? on === 'dark' : dark) ? 'dark' : 'plain';
  return <img src={`/logo/${kind}-${size}@1x.png`} srcSet={[1, 2, 3].map((x) => `/logo/${kind}-${size}@${x}x.png ${x}x`).join(', ')} width={Math.round(size * 1.1)} height={Math.round(size * 1.1)} alt="" />;
}

export const Name = () => <span lang="en" dir="ltr" translate="no">Damascene Art</span>;

/** Language and theme with their words, for the menu. Where the frame of the header has the theme, the menu does not. */
export function Settings() {
  const { lang, swap, t } = useLang();
  const dark = useDark();
  return (
    <div className="hd-settings">
      <button type="button" className="quiet" onClick={swap} lang={lang === 'ar' ? 'en' : 'ar'}><Globe aria-hidden /> {lang === 'ar' ? 'English' : 'العربية'}</button>
      <button type="button" className="quiet hd-theme" onClick={swapTheme}>{dark ? <Sun aria-hidden /> : <Moon aria-hidden />} {dark ? t('الوضع الفاتح', 'Light theme') : t('الوضع الداكن', 'Dark theme')}</button>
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

function SignOut({ onPress }: { onPress: () => void }) {
  const { t } = useLang();
  const { signingOut } = useSession();
  const signOut = useSignOut();
  return <button type="button" className="hd-out" onClick={() => { onPress(); void signOut(); }} disabled={signingOut}><LogOut aria-hidden /> {signingOut ? t('جارٍ تسجيل الخروج…', 'Signing out…') : t('تسجيل الخروج', 'Sign out')}</button>;
}

export function CartLink() {
  const { t } = useLang();
  const { cart } = useSession();
  const count = cart?.items_count ?? 0;
  return (
    <Link className="icon cart-link" to="/cart" aria-label={count ? t(`السلة، فيها ${count}`, `Cart, ${count} in it`) : t('السلة', 'Cart')}>
      <span className="hd-bag"><ShoppingBag aria-hidden />{count > 0 && <b key={count} aria-hidden="true">{count}</b>}</span>
    </Link>
  );
}

/** The sections of the site: first what one can do here, then who we are. `here`: the page that is open is this one, or belongs to it. */
export const useLinks = () => {
  const { t } = useLang();
  const { pathname, search } = useLocation(), named = choosesProduct(search);
  const here = (to: string) => (to === WITH_YOUR_NAME ? pathname === '/custom-order' && named : pathname === to ? !(to === '/custom-order' && named) : pathname.startsWith(`${to}/`));
  return [
    { to: '/shop', text: t('المتجر', 'Shop') },
    { to: '/custom-order', text: t('طلب مخصص', 'Custom order') },
    { to: '/repair', text: t('الترميم', 'Repair') },
    { to: '/scene-editor', text: t('المنتج في غرفتك', 'In your room') },
    { to: WITH_YOUR_NAME, text: t('منتج باسمك', 'With your name') },
    { to: '/branches', text: t('الفروع', 'Branches') },
    { to: '/about', text: t('من نحن', 'About us') },
    { to: '/contact', text: t('تواصل معنا', 'Contact us') },
  ].map((link) => ({ ...link, here: here(link.to) }));
};

/** Search by words, or by a photo. */
export function Find({ id, onGo }: { id: string; onGo?: () => void }) {
  const { t } = useLang();
  const go = useNavigate();
  const find = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const words = String(new FormData(event.currentTarget).get('q')).trim();
    onGo?.();
    void go(searchPage(words));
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

export function MenuSheet({ dialog, children }: { dialog: RefObject<HTMLDialogElement | null>; children: ReactNode }) {
  const { t } = useLang();
  return <dialog ref={dialog} tabIndex={-1} className="hd-sheet hr-sheet" aria-label={t('القائمة', 'Menu')} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>{children}</dialog>;
}

/** A heading in the middle, with a line at both sides. */
export const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="hd-part"><div className="hd-title"><h2>{title}</h2></div>{children}</section>;

export function MenuAccount({ onPress }: { onPress: () => void }) {
  const { t } = useLang();
  const { state, user } = useSession();
  const place = useLocation();
  const links = useAccountLinks();
  if (state !== 'in' || !user) {
    const from = wayIn(place);
    return <div className="hd-in-out"><Link className="solid" to="/login" state={from} onClick={onPress}>{t('تسجيل الدخول', 'Sign in')}</Link><Link className="outline" to="/register" state={from} onClick={onPress}>{t('إنشاء حساب', 'Create account')}</Link></div>;
  }
  return (
    <Part title={t(`أهلاً ${user.first_name}`, `Hello ${user.first_name}`)}>
      <div className="hd-mine">{links.map((link) => <Link key={link.to} className="quiet" to={link.to} onClick={onPress}>{link.text}</Link>)}</div>
      <SignOut onPress={onPress} />
    </Part>
  );
}

export function MenuKinds({ onPress }: { onPress: () => void }) {
  const { t, lang } = useLang();
  const { data } = useLoad('categories', shop.categories);
  if (!data?.length) return null;
  return <Part title={t('التصنيفات', 'Categories')}><div className="hd-kinds">{data.map((one) => <Link key={one.id} to={`/shop?category=${one.id}`} onClick={onPress}>{nameOf(one, lang)}</Link>)}</div></Part>;
}

export function MenuHelp({ onPress }: { onPress: () => void }) {
  const { t } = useLang();
  return (
    <Part title={t('تحتاج مساعدة؟', 'Need help?')}>
      <div className="hd-pair">
        <button type="button" className="outline" onClick={() => { onPress(); openAssistant(); }}><MessagesSquare aria-hidden /> {t('اسأل المساعد', 'Ask the assistant')}</button>
        <a className="outline" href={STORE_CONTACT.whatsapp.href} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> {t('واتساب', 'WhatsApp')}</a>
        <a className="outline" href={STORE_CONTACT.phone.href}><Phone aria-hidden /> {t('اتصل بنا', 'Call us')}</a>
      </div>
    </Part>
  );
}
