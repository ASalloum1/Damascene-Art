import { ChevronDown, Globe, Menu, X } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router';
import '../styles/header-row.css';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Drop } from './Drop';
import { CartLink, Find, Logo, MenuAccount, MenuHelp, MenuKinds, MenuSheet, Name, Settings, useLinks, useMenu } from './parts';
import { useReadingOn, useScrolled } from './scroll';
import { Tools } from './Tools';

const House = ({ onPress }: { onPress?: () => void }) => <Link className="hr-house" to="/" onClick={onPress} aria-label="Damascene Art"><Logo size={64} /><Name /></Link>;

/** The place of the header while the page is on its way: the same row, with the seal and the name alone. */
export const RowStill = () => <header className="hr"><div className="hr-row"><House /></div></header>;

const word = (text: string) => <><span>{text}</span><ChevronDown aria-hidden /></>;

const SHOP = /^\/(shop|products|categories)(\/|$)/;

/** The shop is a link: its categories are in the shop itself. The other two words have a list. */
function Words() {
  const { t } = useLang();
  const { pathname } = useLocation();
  const [store, ...rest] = useLinks();
  const group = (text: string, links: typeof rest) => (
    <Drop button={word(text)} here={links.some(({ to }) => pathname === to || pathname.startsWith(`${to}/`))}>
      {links.map((link) => <NavLink key={link.to} to={link.to}>{link.text}</NavLink>)}
    </Drop>
  );
  return (
    <nav className="hr-nav" aria-label={t('أقسام الموقع', 'Site')}>
      <Link to={store.to} aria-current={pathname === store.to ? 'page' : SHOP.test(pathname) || undefined}>{store.text}</Link>
      {group(t('خدماتنا', 'Services'), rest.slice(0, 3))}
      {group(t('تعرّف علينا', 'About'), rest.slice(3))}
    </nav>
  );
}

/**
 * E: one row over the double line. Three words at its start, the seal and the name exactly in the middle of
 * the page, the tools at its end. On a phone the menu takes the place of the words, and the row goes away while one
 * reads on and comes back as soon as one scrolls up.
 */
export function RowHeader() {
  const { t } = useLang();
  const links = useLinks();
  const { dialog, open, close } = useMenu();
  const stuck = useScrolled(12), away = useReadingOn(200);
  // The menu shows them at once.
  useLoad('categories', shop.categories);
  return (
    <>
      <header className="hr" data-stuck={stuck || undefined} data-away={away || undefined}>
        <div className="hr-row">
          <div className="hr-start"><button className="icon hr-menu" onClick={open} aria-haspopup="dialog" aria-label={t('القائمة', 'Menu')}><Menu aria-hidden /></button><Words /></div>
          <House />
          <Tools />
        </div>
      </header>
      <MenuSheet dialog={dialog} className="hr-sheet">
        <div className="hr-row">
          <div className="hr-start"><button type="button" className="icon hr-menu" onClick={close} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button></div>
          <House onPress={close} />
          <div className="hr-tools"><CartLink /></div>
        </div>
        <div className="hr-body">
          <Find id="hr-find" onGo={close} />
          <nav className="hr-names" aria-label={t('أقسام الموقع', 'Site')}>{links.map((link) => <NavLink key={link.to} to={link.to} onClick={close}>{link.text}</NavLink>)}</nav>
          <MenuAccount onPress={close} />
          <MenuKinds onPress={close} />
          <MenuHelp />
          <Settings sign={Globe} />
        </div>
      </MenuSheet>
    </>
  );
}
