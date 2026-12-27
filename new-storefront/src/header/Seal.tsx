import { Menu, Search } from 'lucide-react';
import { Link, NavLink } from 'react-router';
import '../styles/header-seal.css';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { shop } from '../lib/api';
import { Account, CartLink, CloseMenu, Find, Language, Logo, MenuAccount, MenuHelp, MenuKinds, MenuSheet, Name, Settings, Theme, useLinks, useMenu } from './parts';
import { useReadingOn, useScrolled } from './scroll';

/** The name of the house, and its seal on the line between the header and the page. */
const House = () => <Link className="ha-house" to="/" aria-label="Damascene Art"><Name /><Logo size={96} /></Link>;

/** The place of the header while the page is on its way: the same height, with the name and the seal alone. */
export const SealStill = () => <header className="ha"><House /></header>;

/**
 * A: a shop sign. The name in the middle, the sections at both sides of the seal. While one reads on, only the row of the
 * sections and the seal stay; on a phone the header goes, and it comes back as soon as one scrolls up.
 */
export function SealHeader() {
  const { t } = useLang();
  const links = useLinks();
  const { dialog, open, close } = useMenu();
  const stuck = useScrolled(70), away = useReadingOn(220);
  // The menu shows them at once.
  useLoad('categories', shop.categories);
  const one = (link: (typeof links)[number], className?: string) => <NavLink key={link.to} className={className} to={link.to}>{link.text}</NavLink>;
  return (
    <>
      <header className="ha" data-stuck={stuck || undefined} data-away={away || undefined}>
        <div className="ha-side">
          <div className="ha-tools">
            <button className="icon word ha-menu" onClick={open} aria-haspopup="dialog"><Menu aria-hidden /> <span>{t('القائمة', 'Menu')}</span></button>
            <Link className="icon ha-search" to="/search" aria-label={t('البحث', 'Search')}><Search aria-hidden /></Link>
            <span className="ha-set"><Language /></span>
          </div>
        </div>
        <House />
        <nav className="ha-nav" aria-label={t('أقسام الموقع', 'Site')}>
          <div className="ha-links">{links.slice(0, 2).map((link) => one(link))}{links.slice(2, 4).map((link) => one(link, 'ha-last'))}</div>
          {/* On a small laptop the third and the fourth stand at the other side, so both sides stay even. */}
          <div className="ha-links">{links.slice(2, 4).map((link) => one(link, 'ha-moved'))}{links.slice(4).map((link) => one(link, 'ha-last'))}</div>
        </nav>
        <div className="ha-side ha-far"><div className="ha-tools"><span className="ha-set"><Theme /></span><span className="ha-account"><Account /></span><CartLink /></div></div>
      </header>
      <MenuSheet dialog={dialog} className="ha-sheet">
        <div className="ha-top"><CloseMenu onPress={close} /><Link className="ha-house" to="/" onClick={close} aria-label="Damascene Art"><Name /><Logo size={96} /></Link><CartLink /></div>
        <div className="ha-body">
          <Find id="ha-find" onGo={close} />
          <nav className="ha-list" aria-label={t('أقسام الموقع', 'Site')}>{links.map((link) => <NavLink key={link.to} to={link.to} onClick={close}>{link.text}</NavLink>)}</nav>
          <MenuAccount onPress={close} />
          <MenuKinds onPress={close} />
          <MenuHelp />
          <Settings />
        </div>
      </MenuSheet>
    </>
  );
}
