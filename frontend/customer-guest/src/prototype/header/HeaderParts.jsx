// PROTOTYPE ONLY (#250 round 2). Pieces the store header variants B, C and D share:
// logo, links, cart, search field, and the language and appearance controls that
// moved here from the sign-in and register forms.
import { useId, useState } from 'react';
import { Camera, Gem, Moon, Search, ShoppingCart, Sun } from 'lucide-react';
import { NAV_IDS, navLabel } from './headerCopy.js';
import { useHeaderPreferences } from './headerHooks.js';
import styles from './Header.module.css';

const THEMES = ['light', 'dark', 'system'];

export function Logo({ onNavigate, t }) {
  return (
    <button type="button" className={styles.logo} onClick={() => onNavigate?.('home')} aria-label={t.home}>
      <Gem size={24} className={styles.logoGem} aria-hidden="true" />
      <span className={styles.logoText} dir="rtl">
        <span className={styles.logoAr}>الفن الدمشقي</span>
        <span className={styles.logoEn} dir="ltr">Damascene Art</span>
      </span>
    </button>
  );
}

export function NavLinks({ activePage, onNavigate, lang, t, className = '' }) {
  return (
    <nav className={`${styles.nav} ${className}`} aria-label={t.mainNav}>
      {NAV_IDS.map((id) => (
        <button
          key={id}
          type="button"
          className={activePage === id ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink}
          onClick={() => onNavigate?.(id)}
          aria-current={activePage === id ? 'page' : undefined}
        >
          {navLabel(id, lang)}
        </button>
      ))}
    </nav>
  );
}

export function CartButton({ count, onNavigate, t, labeled = false }) {
  return (
    <button
      type="button"
      className={labeled ? styles.labeledAction : styles.iconButton}
      onClick={() => onNavigate?.('cart')}
      aria-label={t.cartLabel(count)}
    >
      <span className={styles.iconWrap}>
        <ShoppingCart size={labeled ? 20 : 19} aria-hidden="true" />
        {count > 0 ? <span className={styles.badge} aria-hidden="true">{count > 99 ? '99+' : count}</span> : null}
      </span>
      {labeled ? <span className={styles.actionLabel} aria-hidden="true">{t.cart}</span> : null}
    </button>
  );
}

/** A text search that opens the search page with the query, and the photo search beside it. */
export function SearchField({ onNavigate, t, className = '', autoFocus = false }) {
  const [query, setQuery] = useState('');
  const id = useId();
  return (
    <form
      role="search"
      className={`${styles.searchField} ${className}`}
      onSubmit={(event) => {
        event.preventDefault();
        onNavigate?.('search', query.trim() ? { query: query.trim() } : null);
      }}
    >
      <label htmlFor={id} className={styles.visuallyHidden}>{t.search}</label>
      <Search size={17} className={styles.searchIcon} aria-hidden="true" />
      <input
        id={id}
        type="search"
        name="query"
        autoComplete="off"
        dir="auto"
        className={styles.searchInput}
        placeholder={t.searchPlaceholder}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        enterKeyHint="search"
        // The search overlay opens on purpose to type, so it takes focus.
        autoFocus={autoFocus}
      />
      <button type="button" className={styles.cameraButton} onClick={() => onNavigate?.('visual')} aria-label={t.visualSearch} title={t.visualSearch}>
        <Camera size={17} aria-hidden="true" />
      </button>
    </form>
  );
}

/** One button that switches to the other language, written in that language. */
export function LanguageToggle({ short = false, className = '' }) {
  const { t, toggleLanguage } = useHeaderPreferences();
  return (
    <button
      type="button"
      className={`${styles.prefButton} ${className}`}
      onClick={toggleLanguage}
      aria-label={t.switchLanguage}
      lang={t.otherLanguage === 'English' ? 'en' : 'ar'}
    >
      {short ? t.otherLanguageShort : t.otherLanguage}
    </button>
  );
}

/** One button between light and dark (an automatic choice reads as what it shows now). */
export function ThemeToggle({ className = '' }) {
  const { t, dark, setTheme } = useHeaderPreferences();
  return (
    <button
      type="button"
      className={`${styles.prefIcon} ${className}`}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={dark ? t.toLight : t.toDark}
      title={dark ? t.toLight : t.toDark}
    >
      {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
    </button>
  );
}

/** Language and appearance as two labelled choices, for menus and the drawer. */
export function PreferenceChoices() {
  const { lang, t, theme, setTheme, setLanguage } = useHeaderPreferences();
  const base = useId();
  return (
    <div className={styles.choices}>
      <div className={styles.choiceGroup} role="radiogroup" aria-labelledby={`${base}-lang`}>
        <span id={`${base}-lang`} className={styles.choiceLabel}>{t.language}</span>
        <div className={styles.segmented}>
          {[['ar', 'العربية'], ['en', 'English']].map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={lang === value}
              lang={value}
              className={lang === value ? `${styles.segment} ${styles.segmentOn}` : styles.segment}
              onClick={() => setLanguage(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.choiceGroup} role="radiogroup" aria-labelledby={`${base}-theme`}>
        <span id={`${base}-theme`} className={styles.choiceLabel}>{t.appearance}</span>
        <div className={styles.segmented}>
          {THEMES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={theme === value}
              className={theme === value ? `${styles.segment} ${styles.segmentOn}` : styles.segment}
              onClick={() => setTheme(value)}
            >
              {t.themes[value]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
