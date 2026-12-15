// PROTOTYPE ONLY (#250 round 2). The phone menu of header variants B, C and D: the
// links, the account (or sign-in) and the language and appearance choices. The focus
// trap copies Navbar.jsx's drawer so header A stays untouched.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Heart, LogIn, LogOut, MapPin, Package, User, UserPlus, X } from 'lucide-react';
import { NAV_IDS, navLabel } from './headerCopy.js';
import { PreferenceChoices } from './HeaderParts.jsx';
import { firstName, useHeaderPreferences } from './headerHooks.js';
import styles from './Header.module.css';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function HeaderDrawer({ open, onClose, activePage, onNavigate, isLoggedIn, user, onLogout, isLoggingOut, showWishlist = true }) {
  const { lang, dir, t } = useHeaderPreferences();
  const drawerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const drawer = drawerRef.current;
    const inerted = [];
    Array.from(document.body.children).forEach((node) => {
      if (node === drawer || node.contains(drawer) || node.dataset?.headerBackdrop === 'true' || node.hasAttribute('inert')) return;
      node.setAttribute('inert', '');
      inerted.push(node);
    });
    requestAnimationFrame(() => drawer?.querySelector('button')?.focus());
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = Array.from(drawer.querySelectorAll(FOCUSABLE));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    drawer?.addEventListener('keydown', onKey);
    return () => {
      drawer?.removeEventListener('keydown', onKey);
      inerted.forEach((node) => node.removeAttribute('inert'));
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const go = (page) => {
    onNavigate?.(page);
    onClose();
  };
  const accountLinks = [
    { page: 'account', label: t.account, Icon: User },
    { page: 'my-orders', label: t.orders, Icon: Package },
    ...(showWishlist ? [{ page: 'wishlist', label: t.wishlist, Icon: Heart }] : []),
    { page: 'addresses', label: t.addresses, Icon: MapPin },
  ];

  return createPortal(
    <>
      <div className={styles.backdrop} data-header-backdrop="true" onClick={onClose} aria-hidden="true" />
      <div ref={drawerRef} className={styles.drawer} role="dialog" aria-modal="true" aria-label={t.menu} dir={dir} lang={lang}>
        <div className={styles.drawerHead}>
          <p className={styles.drawerHello}>{isLoggedIn ? (firstName(user) ? <>{t.salutation} <bdi>{firstName(user)}</bdi></> : t.hello()) : t.guestHello}</p>
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label={t.closeMenu}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <nav className={styles.drawerNav} aria-label={t.mainNav}>
          {NAV_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={activePage === id ? `${styles.drawerLink} ${styles.drawerLinkActive}` : styles.drawerLink}
              onClick={() => go(id)}
              aria-current={activePage === id ? 'page' : undefined}
            >
              {navLabel(id, lang)}
            </button>
          ))}
        </nav>

        <div className={styles.drawerSection}>
          {isLoggedIn ? (
            <>
              {accountLinks.map((item) => {
                const ItemIcon = item.Icon;
                return (
                  <button key={item.page} type="button" className={styles.drawerItem} onClick={() => go(item.page)}>
                    <ItemIcon size={17} aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </>
          ) : (
            <>
              <button type="button" className={styles.drawerItem} onClick={() => go('login')}>
                <LogIn size={17} aria-hidden="true" />
                {t.signInLong}
              </button>
              <button type="button" className={styles.drawerItem} onClick={() => go('register')}>
                <UserPlus size={17} aria-hidden="true" />
                {t.register}
              </button>
            </>
          )}
        </div>

        <div className={styles.drawerSection}>
          <PreferenceChoices />
        </div>

        {isLoggedIn ? (
          <button
            type="button"
            className={styles.drawerSignOut}
            onClick={() => {
              onLogout?.();
              onClose();
            }}
            disabled={isLoggingOut}
          >
            <LogOut size={17} aria-hidden="true" />
            {isLoggingOut ? t.signingOut : t.signOut}
          </button>
        ) : null}
      </div>
    </>,
    document.body,
  );
}
