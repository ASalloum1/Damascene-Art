import { Heart, Menu, Search, Store } from 'lucide-react';
import { Link, NavLink } from 'react-router';
import '../styles/header-shelf.css';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Account, CartLink, CloseMenu, Find, Language, Logo, MenuAccount, MenuHelp, MenuKinds, MenuSheet, Name, Settings, Theme, useLinks, useMenu } from './parts';
import { useScrolled } from './scroll';

const Brand = () => <Link className="hc-brand" to="/" aria-label="Damascene Art"><Logo size={64} /><Name /></Link>;

/** The place of the header while the page is on its way: the name, and the shelf still empty. */
export const ShelfStill = () => <><header className="hc"><div className="hc-counter"><Brand /></div></header><div className="hc-shelf" /></>;

/** Three of our own products, small, as they stand in their photos. Only to look at: the links beside them say where to go. */
const STANDING = [['shell-box', 900, 740], ['vase', 548, 782], ['mosaic-box', 936, 746]] as const;

/**
 * C: a counter and a shelf. On a computer the search field and words under every sign, and all the sections on the shelf
 * below. On a phone the shelf is at the bottom, where the thumb is, and the name has the top for itself.
 */
export function ShelfHeader() {
  const { t } = useLang();
  const links = useLinks();
  const { dialog, open, close } = useMenu();
  const stuck = useScrolled(20);
  useLoad('categories', shop.categories);
  return (
    <>
      <header className="hc" data-stuck={stuck || undefined}>
        <div className="hc-counter">
          <span className="hc-corner"><Language /></span>
          <Brand />
          <Find id="hc-find" />
          <div className="hc-tools">
            <Link className="hc-sign" to="/wishlist"><Heart aria-hidden /><small>{t('المفضلة', 'Wishlist')}</small></Link>
            <Account className="hc-sign" word />
            <CartLink className="hc-sign" word />
          </div>
          <span className="hc-corner"><Theme /></span>
        </div>
      </header>
      <div className="hc-shelf">
        <nav aria-label={t('أقسام الموقع', 'Site')}>{links.map((link) => <NavLink key={link.to} to={link.to}>{link.text}</NavLink>)}</nav>
        <span className="hc-standing" aria-hidden="true">{STANDING.map(([name, width, height]) => <img key={name} src={`/header/${name}.webp`} alt="" width={width} height={height} />)}</span>
        <span className="hc-set"><Language /><Theme /></span>
      </div>
      <nav className="hc-bar" aria-label={t('أسفل الشاشة', 'Bottom bar')}>
        <NavLink className="hc-sign" to="/shop"><Store aria-hidden /><small>{t('المتجر', 'Shop')}</small></NavLink>
        <NavLink className="hc-sign" to="/search"><Search aria-hidden /><small>{t('البحث', 'Search')}</small></NavLink>
        <CartLink className="hc-sign" word />
        <Account className="hc-sign" word />
        <button className="hc-sign" onClick={open} aria-haspopup="dialog"><Menu aria-hidden /><small>{t('القائمة', 'Menu')}</small></button>
      </nav>
      <MenuSheet dialog={dialog} className="hc-sheet">
        <div className="hc-in">
          <div className="hc-head"><h2>{t('القائمة', 'Menu')}</h2><CloseMenu onPress={close} /></div>
          <nav className="hc-list" aria-label={t('أقسام الموقع', 'Site')}>{links.map((link) => <NavLink key={link.to} to={link.to} onClick={close}>{link.text}</NavLink>)}</nav>
          <MenuAccount onPress={close} />
          <MenuKinds onPress={close} />
          <MenuHelp />
          <Settings />
        </div>
      </MenuSheet>
    </>
  );
}
