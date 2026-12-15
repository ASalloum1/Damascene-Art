// PROTOTYPE ONLY (#250 round 2). Header B: one row with a search field (the photo
// search sits inside it) and one account menu. The menu holds what used to be separate
// icons (wishlist, account, sign out) plus language and appearance; a guest's menu
// holds sign in, create account, language and appearance. The cart stays visible.
import { useCallback, useRef, useState } from 'react';
import { ChevronDown, Heart, LogIn, LogOut, MapPin, Menu, Package, Search, User, UserPlus } from 'lucide-react';
import { HeaderDrawer } from './HeaderDrawer.jsx';
import { CartButton, Logo, NavLinks, PreferenceChoices, SearchField } from './HeaderParts.jsx';
import { firstName, useDismiss, useHeaderPreferences } from './headerHooks.js';
import styles from './Header.module.css';

function AccountMenu({ isLoggedIn, user, onNavigate, onLogout, isLoggingOut }) {
  const { t } = useHeaderPreferences();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const close = useCallback((options) => {
    setOpen(false);
    if (options?.restoreFocus) buttonRef.current?.focus();
  }, []);
  useDismiss(rootRef, open, close);

  const go = (page) => {
    setOpen(false);
    onNavigate?.(page);
  };
  const name = firstName(user);
  const items = isLoggedIn
    ? [
      { page: 'account', label: t.account, Icon: User },
      { page: 'my-orders', label: t.orders, Icon: Package },
      { page: 'wishlist', label: t.wishlist, Icon: Heart },
      { page: 'addresses', label: t.addresses, Icon: MapPin },
    ]
    : [
      { page: 'login', label: t.signInLong, Icon: LogIn },
      { page: 'register', label: t.register, Icon: UserPlus },
    ];

  return (
    <div ref={rootRef} className={styles.menuRoot}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.accountTrigger}
        aria-expanded={open}
        aria-controls="header-b-account-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.avatar} aria-hidden="true">
          {isLoggedIn && name ? name.slice(0, 1) : <User size={16} />}
        </span>
        <span className={styles.triggerText}>{isLoggedIn ? (<bdi>{name || t.account}</bdi>) : t.signIn}</span>
        <ChevronDown size={15} aria-hidden="true" className={styles.chevron} />
        <span className={styles.visuallyHidden}>{t.accountMenu}</span>
      </button>
      {open ? (
        <div id="header-b-account-menu" className={styles.menuPanel}>
          <p className={styles.menuHello}>{isLoggedIn ? (name ? <>{t.salutation} <bdi>{name}</bdi></> : t.hello()) : t.guestHello}</p>
          <ul className={styles.menuList}>
            {items.map((item) => {
              const ItemIcon = item.Icon;
              return (
                <li key={item.page}>
                  <button type="button" className={styles.menuItem} onClick={() => go(item.page)}>
                    <ItemIcon size={17} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className={styles.menuSection}>
            <PreferenceChoices />
          </div>
          {isLoggedIn ? (
            <button
              type="button"
              className={styles.menuSignOut}
              onClick={() => {
                setOpen(false);
                onLogout?.();
              }}
              disabled={isLoggingOut}
            >
              <LogOut size={17} aria-hidden="true" />
              <span>{isLoggingOut ? t.signingOut : t.signOut}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function HeaderB(props) {
  const { activePage, onNavigate, cartCount, isLoggedIn, user, onLogout, isLoggingOut, mobileMenuOpen, onMobileMenuOpen, onMobileMenuClose } = props;
  const { lang, dir, t } = useHeaderPreferences();
  return (
    <>
      <header role="banner" className={styles.header} dir={dir} lang={lang} data-header-variant="B">
        <div className={styles.row}>
          <Logo onNavigate={onNavigate} t={t} />
          <NavLinks activePage={activePage} onNavigate={onNavigate} lang={lang} t={t} className={styles.desktopOnly} />
          <div className={styles.tray}>
            <SearchField onNavigate={onNavigate} t={t} className={styles.desktopOnly} />
            <button type="button" className={`${styles.iconButton} ${styles.mobileOnly}`} onClick={() => onNavigate?.('search')} aria-label={t.search}>
              <Search size={19} aria-hidden="true" />
            </button>
            <div className={styles.desktopOnly}>
              <AccountMenu isLoggedIn={isLoggedIn} user={user} onNavigate={onNavigate} onLogout={onLogout} isLoggingOut={isLoggingOut} />
            </div>
            <CartButton count={cartCount} onNavigate={onNavigate} t={t} />
            <button type="button" className={`${styles.iconButton} ${styles.mobileOnly}`} onClick={onMobileMenuOpen} aria-label={t.openMenu} aria-expanded={mobileMenuOpen}>
              <Menu size={21} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      <HeaderDrawer
        open={mobileMenuOpen}
        onClose={onMobileMenuClose}
        activePage={activePage}
        onNavigate={onNavigate}
        isLoggedIn={isLoggedIn}
        user={user}
        onLogout={onLogout}
        isLoggingOut={isLoggingOut}
      />
    </>
  );
}
