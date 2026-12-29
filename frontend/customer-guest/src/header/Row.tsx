import { ChevronDown, Menu, X } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import '../styles/header-row.css';
import { Ask } from '../assistant/Ask';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useMedia } from '../lib/media';
import { Drop } from './Drop';
import { CartLink, Find, Logo, MenuAccount, MenuHelp, MenuKinds, MenuSheet, Name, Settings, useLinks, useMenu } from './parts';
import { useReadingOn, useScrolled } from './scroll';
import { Tools } from './Tools';

const House = ({ onPress }: { onPress?: () => void }) => <Link className="hr-house" to="/" onClick={onPress} aria-label="Damascene Art"><Logo size={64} /><Name /></Link>;

/** The place of the header while the page is on its way: the same row, with the seal and the name alone. On a phone they stand after the room of the menu's button. */
export const RowStill = () => <header className="hr"><div className="hr-row"><div className="hr-start"><span className="icon hr-menu" /></div><House /></div></header>;

const word = (text: string) => <><span>{text}</span><ChevronDown aria-hidden /></>;

const SHOP = /^\/(shop|products|categories)(\/|$)/;

/** The shop is a link: its categories are in the shop itself. The other two words have a list. */
function Words() {
  const { t } = useLang();
  const { pathname } = useLocation();
  const [store, ...rest] = useLinks();
  const group = (text: string, links: typeof rest) => (
    <Drop button={word(text)} here={links.some(({ here }) => here)}>
      {links.map(({ to, text: name, here }) => <Link key={to} to={to} aria-current={here ? 'page' : undefined}>{name}</Link>)}
    </Drop>
  );
  return (
    <nav className="hr-nav" aria-label={t('أقسام الموقع', 'Site')}>
      <Link to={store.to} aria-current={pathname === store.to ? 'page' : SHOP.test(pathname) || undefined}>{store.text}</Link>
      {group(t('خدماتنا', 'Services'), rest.slice(0, 4))}
      {group(t('تعرّف علينا', 'About'), rest.slice(4))}
    </nav>
  );
}

/**
 * The menu replaces the words on smaller screens. When the tools have their frame, the jasmine
 * belongs beside the menu so the name can stay in the middle. Tab follows the same order.
 */
export function RowHeader() {
  const { t } = useLang();
  const links = useLinks();
  const { dialog, open, close } = useMenu();
  const byMenu = useMedia('(min-width: 48em)');
  const assistant = <Ask at="header" />;
  const stuck = useScrolled(12), [away, comeBack] = useReadingOn(200);
  // The menu shows them at once.
  useLoad('categories', shop.categories);
  return (
    <>
      {/* The focus comes back to a button here when the assistant or the menu closes, so the row is there then. */}
      <header className="hr" data-stuck={stuck || undefined} data-away={away || undefined} onFocus={comeBack}>
        <div className="hr-row">
          <div className="hr-start">
            <button className="icon hr-menu" onClick={open} aria-haspopup="dialog" aria-label={t('القائمة', 'Menu')}><Menu aria-hidden /></button>
            <Words />
            {byMenu && assistant}
          </div>
          <House />
          <div className="hr-end">{!byMenu && assistant}<Tools /></div>
        </div>
      </header>
      <MenuSheet dialog={dialog}>
        <div className="hr-row">
          <div className="hr-start"><button type="button" className="icon hr-menu" onClick={close} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button></div>
          <House onPress={close} />
          <div className="hr-tools"><CartLink /></div>
        </div>
        <div className="hr-body">
          <Find id="hr-find" onGo={close} />
          <nav className="hr-names" aria-label={t('أقسام الموقع', 'Site')}>{links.map(({ to, text, here }) => <Link key={to} to={to} onClick={close} aria-current={here ? 'page' : undefined}>{text}</Link>)}</nav>
          <MenuAccount onPress={close} />
          <MenuKinds onPress={close} />
          <MenuHelp onPress={close} />
          <Settings />
        </div>
      </MenuSheet>
    </>
  );
}
