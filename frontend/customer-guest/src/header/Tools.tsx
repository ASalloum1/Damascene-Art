import { Globe, LogIn, LogOut, Moon, Search, Sun, UserPlus } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router';
import { openFind } from '../find/open';
import { useLang } from '../lib/lang';
import { wayIn } from '../lib/places';
import { useSession } from '../lib/session';
import { useSignOut } from '../lib/sign-out';
import { swapTheme, useDark } from '../lib/theme';
import { Drop } from './Drop';
import { CartLink, Face, useAccountLinks } from './parts';

/** There are two languages, so one press changes to the other. Its name is in its own letters. */
function Language() {
  const { lang, swap } = useLang();
  const [name, code] = lang === 'ar' ? ['English', 'en'] : ['العربية', 'ar'];
  return <button type="button" className="icon hr-lang" onClick={swap} lang={code} aria-label={name} title={name}><Globe aria-hidden /></button>;
}

/** The sign and the name of what one press changes to. */
function Theme() {
  const { t } = useLang();
  const dark = useDark(), name = dark ? t('الوضع الفاتح', 'Light theme') : t('الوضع الداكن', 'Dark theme');
  return <button type="button" className="icon hr-theme" onClick={swapTheme} aria-label={name} title={name}>{dark ? <Sun aria-hidden /> : <Moon aria-hidden />}</button>;
}

/** Opens the search window. So does Ctrl+K, on every page. */
function Find() {
  const { t } = useLang();
  return <button type="button" className="icon hr-search" onClick={() => openFind()} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" aria-label={t('البحث', 'Search')}><Search aria-hidden /></button>;
}

/** The customer's own list, or the ways in for a guest. */
function Account() {
  const { t } = useLang();
  const { state, user, signingOut } = useSession();
  const place = useLocation();
  const links = useAccountLinks(), signOut = useSignOut();
  if (state !== 'in' || !user) {
    const from = wayIn(place);
    return (
      <Drop className="hr-account" button={<Face url={null} />} label={t('الحساب', 'Account')}>
        <Link to="/login" state={from}><LogIn aria-hidden /> {t('تسجيل الدخول', 'Sign in')}</Link>
        <Link to="/register" state={from}><UserPlus aria-hidden /> {t('إنشاء حساب', 'Create account')}</Link>
      </Drop>
    );
  }
  return (
    <Drop className="hr-account" button={<Face url={user.profile_photo_url} />} label={t(`حسابي: ${user.first_name}`, `My account: ${user.first_name}`)}>
      <p>{t('أهلاً', 'Hello')} <bdi>{user.first_name}</bdi></p>
      {links.map((link) => <NavLink key={link.to} to={link.to}>{link.text}</NavLink>)}
      <button type="button" onClick={() => void signOut()} disabled={signingOut}><LogOut aria-hidden /> {signingOut ? t('جارٍ تسجيل الخروج…', 'Signing out…') : t('تسجيل الخروج', 'Sign out')}</button>
    </Drop>
  );
}

/** The language, the theme, the search, the account and the cart, in one frame at the end of the row. */
export const Tools = () => <div className="hr-tools"><Language /><Theme /><Find /><Account /><CartLink /></div>;
