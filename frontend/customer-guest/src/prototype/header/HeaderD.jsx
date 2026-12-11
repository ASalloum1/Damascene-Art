// PROTOTYPE ONLY (#250 round 2). Header D: search first. The sticky row is the logo, a
// wide search field (photo search inside) and three actions with words under their
// icons (account or sign in, wishlist, cart). The links, language, appearance and sign
// out sit in a second row that scrolls away; on a phone the second row is the search.
import { Heart, LogOut, Menu, User } from 'lucide-react';
import { HeaderDrawer } from './HeaderDrawer.jsx';
import {
  CartButton, LanguageToggle, Logo, NavLinks, SearchField, ThemeToggle,
} from './HeaderParts.jsx';
import { firstName, useHeaderPreferences } from './headerHooks.js';
import styles from './Header.module.css';

export function HeaderD(props) {
  const { activePage, onNavigate, cartCount, isLoggedIn, user, onLogout, isLoggingOut, mobileMenuOpen, onMobileMenuOpen, onMobileMenuClose } = props;
  const { lang, dir, t } = useHeaderPreferences();
  const name = firstName(user);

  return (
    <>
      <header role="banner" className={styles.header} dir={dir} lang={lang} data-header-variant="D">
        <div className={styles.row}>
          <Logo onNavigate={onNavigate} t={t} />
          <SearchField onNavigate={onNavigate} t={t} className={`${styles.searchWide} ${styles.desktopOnly}`} />
          <div className={styles.tray}>
            <button
              type="button"
              className={styles.labeledAction}
              onClick={() => onNavigate?.(isLoggedIn ? 'account' : 'login')}
            >
              <span className={styles.iconWrap}><User size={20} aria-hidden="true" /></span>
              <span className={styles.actionLabel}>{isLoggedIn ? (name || t.account) : t.signIn}</span>
            </button>
            <button type="button" className={`${styles.labeledAction} ${styles.desktopOnly}`} onClick={() => onNavigate?.('wishlist')}>
              <span className={styles.iconWrap}><Heart size={20} aria-hidden="true" /></span>
              <span className={styles.actionLabel}>{t.wishlist}</span>
            </button>
            <CartButton count={cartCount} onNavigate={onNavigate} t={t} labeled />
            <button type="button" className={`${styles.iconButton} ${styles.mobileOnly}`} onClick={onMobileMenuOpen} aria-label={t.openMenu} aria-expanded={mobileMenuOpen}>
              <Menu size={21} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      <div className={styles.subRow} dir={dir} lang={lang} data-header-variant="D">
        <div className={`${styles.subRowInner} ${styles.desktopOnly}`}>
          <NavLinks activePage={activePage} onNavigate={onNavigate} lang={lang} t={t} className={styles.subNav} />
          <div className={styles.subPrefs}>
            <LanguageToggle className={styles.stripLanguage} />
            <span className={styles.stripDivider} aria-hidden="true" />
            <ThemeToggle />
            {isLoggedIn ? (
              <>
                <span className={styles.stripDivider} aria-hidden="true" />
                <button type="button" className={styles.stripLink} onClick={onLogout} disabled={isLoggingOut}>
                  <LogOut size={15} aria-hidden="true" />
                  {isLoggingOut ? t.signingOut : t.signOut}
                </button>
              </>
            ) : null}
          </div>
        </div>
        <div className={`${styles.subRowInner} ${styles.mobileOnly}`}>
          <SearchField onNavigate={onNavigate} t={t} className={styles.searchMobile} />
        </div>
      </div>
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
