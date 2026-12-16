import { useEffect, useRef, useState } from 'react';
import { Gem, Search, Heart, ShoppingCart, Menu, X, User, LogOut, Settings2 } from 'lucide-react';
import { AuthPreferenceControls } from '../../../shared/AuthPreferences.jsx';
import { Button } from './Button.jsx';
import { VisualSearchButton } from './VisualSearchButton.jsx';
import { navLinks } from '../data/index.js';
import styles from './Navbar.module.css';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function isEditableTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function' && el.closest('[role="textbox"]')) return true;
  return false;
}

export function Navbar({
  activePage,
  onNavigate,
  cartCount = 0,
  isLoggedIn = false,
  authLanguage = 'ar',
  onLogout,
  isLoggingOut = false,
  mobileMenuOpen = false,
  onMobileMenuOpen,
  onMobileMenuClose,
}) {
  const drawerRef = useRef(null);
  const previouslyFocusedRef = useRef(null);
  const cartBadgeRef = useRef(null);
  const [prevCartCount, setPrevCartCount] = useState(cartCount);
  const [cartBumpClass, setCartBumpClass] = useState('');

  // ── Cart-count micro-interaction (skip mount, fire only on increase) ──
  // Compared during render, so the bump class lands in the same commit as
  // the new count instead of in a second render triggered from an effect.
  if (cartCount !== prevCartCount) {
    setPrevCartCount(cartCount);
    if (cartCount > prevCartCount) {
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      setCartBumpClass(reduced ? styles.bumpingReduced : styles.bumping);
    }
  }

  // ── Drawer manual focus-trap (mirrors admin Modal pattern) ──
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    // Stash the previously-focused element so we can restore on close.
    previouslyFocusedRef.current = document.activeElement;

    const drawer = drawerRef.current;
    if (!drawer) return undefined;

    // Apply `inert` to outside content so SR + Tab order stay inside the drawer.
    const inertedNodes = [];
    const bodyChildren = Array.from(document.body.children);
    bodyChildren.forEach((node) => {
      // Skip the drawer itself, the backdrop, and any node that already contains the drawer.
      if (node === drawer) return;
      if (node.contains(drawer)) return;
      if (node.dataset && node.dataset.navbarBackdrop === 'true') return;
      if (!node.hasAttribute('inert')) {
        node.setAttribute('inert', '');
        inertedNodes.push(node);
      }
    });

    // Focus the drawer's close button as the natural first target.
    const closeBtn = drawer.querySelector(`.${styles.drawerClose}`);
    if (closeBtn && typeof closeBtn.focus === 'function') {
      // Defer one frame to make sure transitions/visibility have settled.
      requestAnimationFrame(() => closeBtn.focus());
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onMobileMenuClose?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = Array.from(drawer.querySelectorAll(FOCUSABLE_SELECTOR));
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !drawer.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    drawer.addEventListener('keydown', handleKeyDown);

    return () => {
      drawer.removeEventListener('keydown', handleKeyDown);
      inertedNodes.forEach((node) => node.removeAttribute('inert'));
      const previouslyFocused = previouslyFocusedRef.current;
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [mobileMenuOpen, onMobileMenuClose]);

  // Clear the bump class once its animation has played.
  useEffect(() => {
    if (!cartBumpClass) return undefined;
    const duration = cartBumpClass === styles.bumpingReduced ? 100 : 240;
    const t = setTimeout(() => setCartBumpClass(''), duration);
    return () => clearTimeout(t);
  }, [cartBumpClass]);

  // ── `/` keyboard chord opens search (with editable-target + drawer guards) ──
  useEffect(() => {
    const handleSlash = (e) => {
      if (e.key !== '/') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (mobileMenuOpen) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      onNavigate?.('search');
    };
    document.addEventListener('keydown', handleSlash);
    return () => document.removeEventListener('keydown', handleSlash);
  }, [mobileMenuOpen, onNavigate]);

  const cartBadgeClassName = [styles.cartBadge, cartBumpClass].filter(Boolean).join(' ');
  const galleryPreview = import.meta.env.DEV && location.pathname.startsWith('/products/') &&
    ['A', 'B'].includes(new URLSearchParams(location.search).get('variant'));

  return (
    <>
      <header role="banner" className={styles.header}>
        <div className={styles.inner}>
          {/* Logo */}
          <button
            type="button"
            className={styles.logo}
            onClick={() => onNavigate?.('home')}
            aria-label="الرئيسية — الفن الدمشقي"
          >
            <Gem size={24} className={styles.logoGem} />
            <div className={styles.logoText}>
              <span className={styles.logoAr}>الفن الدمشقي</span>
              <span className={styles.logoEn}>Damascene Art</span>
            </div>
          </button>

          {/* Desktop nav */}
          <nav className={styles.desktopNav} aria-label="التنقل الرئيسي">
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                className={`${styles.navBtn} ${activePage === link.id ? styles.navBtnActive : ''}`}
                onClick={() => onNavigate?.(link.id)}
                aria-current={activePage === link.id ? 'page' : undefined}
              >
                {link.label}
              </button>
            ))}
          </nav>

          {/* Icon tray */}
          <div className={styles.iconTray}>
            {galleryPreview && (
              <>
                <button type="button" className={`${styles.iconBtn} ${styles.desktopPreferences}`} popoverTarget="gallery-preferences"
                  aria-label={authLanguage === 'en' ? 'Language and appearance' : 'اللغة والمظهر'}>
                  <Settings2 size={18} aria-hidden="true" />
                </button>
                <div popover="auto" id="gallery-preferences" className={styles.galleryPreferences}>
                  <AuthPreferenceControls />
                </div>
              </>
            )}
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => onNavigate?.('search')}
              aria-label="البحث"
              aria-keyshortcuts="/"
            >
              <Search size={18} />
            </button>

            <VisualSearchButton onNavigate={onNavigate} />

            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => onNavigate?.('wishlist')}
              aria-label="المفضلة"
            >
              <Heart size={18} />
            </button>

            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => onNavigate?.('cart')}
              aria-label={`السلة — ${cartCount} منتج`}
            >
              <ShoppingCart size={18} />
              {cartCount > 0 ? (
                <span ref={cartBadgeRef} className={cartBadgeClassName}>
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              ) : null}
            </button>

            {isLoggedIn ? (
              <>
                <button
                  type="button"
                  className={styles.accountBtn}
                  onClick={() => onNavigate?.('account')}
                  aria-label="حسابي"
                >
                  <User size={18} />
                </button>
                <button
                  type="button"
                  className={`${styles.iconBtn} ${styles.desktopLogout}`}
                  onClick={onLogout}
                  disabled={isLoggingOut}
                  aria-label={isLoggingOut ? (authLanguage === 'en' ? 'Signing out' : 'جارٍ تسجيل الخروج') : (authLanguage === 'en' ? 'Sign out' : 'تسجيل الخروج')}
                >
                  <LogOut size={18} />
                </button>
              </>
            ) : (
              <div className={styles.loginBtn}>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<User size={14} />}
                  onClick={() => onNavigate?.('login')}
                >
                  الدخول
                </Button>
              </div>
            )}

            {/* Hamburger */}
            <button
              type="button"
              className={`${styles.iconBtn} ${styles.hamburger}`}
              onClick={onMobileMenuOpen}
              aria-label="فتح القائمة"
            >
              <Menu size={20} />
            </button>
          </div>
        </div>
      </header>

      {/* Backdrop */}
      {mobileMenuOpen ? (
        <div
          className={styles.backdrop}
          data-navbar-backdrop="true"
          onClick={onMobileMenuClose}
          aria-hidden="true"
        />
      ) : null}

      {/* Drawer */}
      <div
        ref={drawerRef}
        className={`${styles.drawer} ${mobileMenuOpen ? styles.drawerOpen : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="قائمة التنقل"
      >
        <button
          type="button"
          className={styles.drawerClose}
          onClick={onMobileMenuClose}
          aria-label="إغلاق القائمة"
        >
          <X size={20} />
        </button>

        <nav className={styles.drawerNav}>
          {navLinks.map((link) => (
            <button
              key={link.id}
              type="button"
              className={`${styles.drawerNavBtn} ${activePage === link.id ? styles.drawerNavBtnActive : ''}`}
              onClick={() => {
                onNavigate?.(link.id);
                onMobileMenuClose?.();
              }}
              aria-current={activePage === link.id ? 'page' : undefined}
            >
              {link.label}
            </button>
          ))}
        </nav>

        {galleryPreview && <div className={styles.drawerPreferences}><AuthPreferenceControls /></div>}
        <div className={styles.drawerLogin}>
          <Button
            variant="primary"
            full
            icon={<User size={14} />}
            onClick={() => {
              onNavigate?.(isLoggedIn ? 'account' : 'login');
              onMobileMenuClose?.();
            }}
          >
            {isLoggedIn ? 'حسابي' : 'الدخول'}
          </Button>
          {isLoggedIn ? (
            <button
              type="button"
              className={styles.drawerLogout}
              onClick={() => {
                onLogout?.();
                onMobileMenuClose?.();
              }}
              disabled={isLoggingOut}
            >
              <LogOut size={16} aria-hidden="true" />
              {isLoggingOut
                ? (authLanguage === 'en' ? 'Signing out...' : 'جارٍ تسجيل الخروج...')
                : (authLanguage === 'en' ? 'Sign out' : 'تسجيل الخروج')}
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}

export default Navbar;
