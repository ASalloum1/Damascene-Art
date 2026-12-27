import { ChevronDown, Menu, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import '../styles/header-lid.css';
import { shop } from '../lib/api';
import { useDropDown } from '../lib/dropdown';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { photoProps } from '../lib/picture';
import { Account, CartLink, CloseMenu, Find, Language, Logo, MenuAccount, MenuHelp, MenuSheet, Name, Settings, Theme, useLinks, useMenu } from './parts';

const Brand = ({ onPress }: { onPress?: () => void }) => <Link className="hb-brand" to="/" onClick={onPress} aria-label="Damascene Art"><Logo size={64} on="dark" /><Name /></Link>;

/** The place of the header while the page is on its way: the lid with the name alone. */
export const LidStill = () => <header className="hb"><div className="hb-lid"><Brand /></div></header>;

/** What lies in the box: every category with a photo of one of its products, and the whole shop first. */
function Compartments({ onPress }: { onPress: () => void }) {
  const { t, lang } = useLang();
  const { data: categories } = useLoad('categories', shop.categories);
  const { data: pieces } = useLoad('pieces', shop.all);
  const seen = new Set<number>();
  const pictureOf = (id: number) => { const own = pieces?.filter((piece) => piece.category?.id === id && piece.images.length) ?? [], one = own.find((piece) => !seen.has(piece.id)); if (one) seen.add(one.id); return one?.images[0]; };
  const kinds = (categories ?? []).map((one) => ({ to: `/shop?category=${one.id}`, name: nameOf(one, lang), picture: pictureOf(one.id) }));
  const rest = pieces?.findLast((piece) => piece.images.length && !seen.has(piece.id))?.images[0] ?? kinds[0]?.picture;
  return (
    <ul className="hb-cells">
      {[{ to: '/shop', name: t('كل المنتجات', 'All products'), picture: rest }, ...kinds].map((one) => (
        <li key={one.to}><Link to={one.to} onClick={onPress}><span className="hb-cell">{one.picture && <img {...photoProps(one.picture, '220px')} alt="" width={220} height={275} loading="lazy" />}</span><b>{one.name}</b></Link></li>
      ))}
    </ul>
  );
}

/** «المتجر»: opens the box under the lid. The way to every product is the first compartment. */
function ShopBox() {
  const { t } = useLang();
  const { key, pathname } = useLocation();
  const { box, open, setOpen } = useDropDown<HTMLDivElement>();
  const [at, setAt] = useState(key);
  if (at !== key) { setAt(key); setOpen(false); }
  return (
    <div className="hb-shop" ref={box}>
      <button type="button" aria-expanded={open} aria-controls="hb-box" data-here={/^\/(shop|products|categories)/.test(pathname) || undefined} onClick={() => setOpen((was) => !was)}>{t('المتجر', 'Shop')} <ChevronDown aria-hidden /></button>
      {open && <div className="hb-box" id="hb-box"><Compartments onPress={() => setOpen(false)} /></div>}
    </div>
  );
}

/** B: the lid of a box. A band of the walnut from our own photos, always there; what is in the shop lies under it. */
export function LidHeader() {
  const { t } = useLang();
  const links = useLinks();
  const { dialog, open, close } = useMenu();
  return (
    <>
      <header className="hb">
        <div className="hb-lid">
          <Brand />
          <nav className="hb-nav" aria-label={t('أقسام الموقع', 'Site')}><ShopBox />{links.slice(1).map((link) => <NavLink key={link.to} to={link.to}>{link.text}</NavLink>)}</nav>
          <div className="hb-tools">
            <Link className="icon hb-search" to="/search" aria-label={t('البحث', 'Search')}><Search aria-hidden /></Link>
            <span className="hb-set"><Theme /><Language /></span>
            <span className="hb-account"><Account /></span>
            <CartLink />
            <button className="icon word hb-menu" onClick={open} aria-haspopup="dialog"><Menu aria-hidden /> <span>{t('القائمة', 'Menu')}</span></button>
          </div>
        </div>
      </header>
      <MenuSheet dialog={dialog} className="hb-sheet">
        <div className="hb-lid"><Brand onPress={close} /><CloseMenu onPress={close} /></div>
        <div className="hb-body">
          <Find id="hb-find" onGo={close} />
          <Compartments onPress={close} />
          <nav className="hb-list" aria-label={t('أقسام الموقع', 'Site')}>{links.slice(1).map((link) => <NavLink key={link.to} to={link.to} onClick={close}>{link.text}</NavLink>)}</nav>
          <MenuAccount onPress={close} />
          <MenuHelp />
          <Settings />
        </div>
      </MenuSheet>
    </>
  );
}
