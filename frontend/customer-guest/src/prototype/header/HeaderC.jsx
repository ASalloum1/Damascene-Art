// PROTOTYPE ONLY (#250 round 2). Header C: two tiers. A thin strip above the header
// holds language, appearance and the account as words (sign in and create account, or
// the name, my account and sign out); it scrolls away. The sticky bar keeps three icons:
// search (a panel with the text field and the photo search), wishlist and cart.
import { useCallback, useRef, useState } from 'react';
import { Heart, Menu, Search, X } from 'lucide-react';
import { HeaderDrawer } from './HeaderDrawer.jsx';
import {
  CartButton, LanguageToggle, Logo, NavLinks, SearchField, ThemeToggle,
} from './HeaderParts.jsx';
import { firstName, useDismiss, useHeaderPreferences } from './headerHooks.js';
import styles from './Header.module.css';

function Strip({ isLoggedIn, user, onNavigate, onLogout, isLoggingOut }) {
  const { lang, dir, t } = useHeaderPreferences();
  return (
    <div className={styles.strip} dir={dir} lang={lang} data-header-variant="C">
      <div className={styles.stripRow}>
        <div className={styles.stripPrefs}>
          <LanguageToggle className={styles.stripLanguage} />
          <span className={styles.stripDivider} aria-hidden="true" />
          <ThemeToggle />
        </div>
        <div className={styles.stripAccount}>
          {isLoggedIn ? (
            <>
              <span className={`${styles.stripHello} ${styles.desktopOnly}`}>{t.hello(firstName(user))}</span>
              <button type="button" className={styles.stripLink} onClick={() => onNavigate?.('account')}>{t.account}</button>
              <span className={`${styles.stripDot} ${styles.desktopOnly}`} aria-hidden="true">·</span>
              <button type="button" className={`${styles.stripLink} ${styles.desktopOnly}`} onClick={onLogout} disabled={isLoggingOut}>
                {isLoggingOut ? t.signingOut : t.signOut}
              </button>
            </>
          ) : (
            <>
              <button type="button" className={styles.stripLink} onClick={() => onNavigate?.('login')}>{t.signInLong}</button>
              <span className={styles.stripDot} aria-hidden="true">·</span>
              <button type="button" className={styles.stripLink} onClick={() => onNavigate?.('register')}>{t.register}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function HeaderC(props) {
  const { activePage, onNavigate, cartCount, isLoggedIn, user, onLogout, isLoggingOut, mobileMenuOpen, onMobileMenuOpen, onMobileMenuClose } = props;
  const { lang, dir, t } = useHeaderPreferences();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef(null);
  const searchButtonRef = useRef(null);
  const closeSearch = useCallback((options) => {
    setSearchOpen(false);
    if (options?.restoreFocus) searchButtonRef.current?.focus();
  }, []);
  useDismiss(searchRef, searchOpen, closeSearch);

  const navigateFromSearch = (page, params) => {
    setSearchOpen(false);
    onNavigate?.(page, params);
  };

  return (
    <>
      <Strip isLoggedIn={isLoggedIn} user={user} onNavigate={onNavigate} onLogout={onLogout} isLoggingOut={isLoggingOut} />
      <header role="banner" className={styles.header} dir={dir} lang={lang} data-header-variant="C">
        <div ref={searchRef} className={styles.row}>
          <Logo onNavigate={onNavigate} t={t} />
          <NavLinks activePage={activePage} onNavigate={onNavigate} lang={lang} t={t} className={styles.desktopOnly} />
          <div className={styles.tray}>
            <button
              ref={searchButtonRef}
              type="button"
              className={searchOpen ? `${styles.iconButton} ${styles.iconButtonOn}` : styles.iconButton}
              onClick={() => setSearchOpen((value) => !value)}
              aria-expanded={searchOpen}
              aria-controls="header-c-search"
              aria-label={searchOpen ? t.closeSearch : t.search}
            >
              {searchOpen ? <X size={19} aria-hidden="true" /> : <Search size={19} aria-hidden="true" />}
            </button>
            <button type="button" className={`${styles.iconButton} ${styles.desktopOnly}`} onClick={() => onNavigate?.('wishlist')} aria-label={t.wishlist}>
              <Heart size={19} aria-hidden="true" />
            </button>
            <CartButton count={cartCount} onNavigate={onNavigate} t={t} />
            <button type="button" className={`${styles.iconButton} ${styles.mobileOnly}`} onClick={onMobileMenuOpen} aria-label={t.openMenu} aria-expanded={mobileMenuOpen}>
              <Menu size={21} aria-hidden="true" />
            </button>
          </div>
          {searchOpen ? (
            <div id="header-c-search" className={styles.searchPanel}>
              <SearchField onNavigate={navigateFromSearch} t={t} className={styles.searchPanelField} autoFocus />
            </div>
          ) : null}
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
