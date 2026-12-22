import { useId, useState } from 'react';
import { Camera, Gem, Search, ShoppingCart } from 'lucide-react';
import { NAV_IDS, navLabel } from './headerCopy.js';
import { useHeaderPreferences } from './headerHooks.js';
import styles from './Header.module.css';

const THEMES = ['light', 'dark', 'system'];

export function Logo({ onNavigate, t }) {
  return (
    <button type="button" className={styles.logo} onClick={() => onNavigate?.('home')} aria-label={t.home}>
      <Gem size={24} className={styles.logoGem} aria-hidden="true" />
      <span className={styles.logoText} dir="rtl">
        <span className={styles.logoAr} lang="ar">الفن الدمشقي</span>
        <span className={styles.logoEn} lang="en" dir="ltr">Damascene Art</span>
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

export function CartButton({ count, onNavigate, t }) {
  return (
    <button
      type="button"
      className={styles.iconButton}
      onClick={() => onNavigate?.('cart')}
      aria-label={t.cartLabel(count)}
    >
      <span className={styles.iconWrap}>
        <ShoppingCart size={19} aria-hidden="true" />
        {count > 0 ? <span className={styles.badge} aria-hidden="true">{count > 99 ? '99+' : count}</span> : null}
      </span>
    </button>
  );
}

/** A text search that opens the search page with the query, and the photo search beside it. */
export function SearchField({ onNavigate, t, className = '' }) {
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
      />
      <button type="button" className={styles.cameraButton} onClick={() => onNavigate?.('visual')} aria-label={t.visualSearch} title={t.visualSearch}>
        <Camera size={17} aria-hidden="true" />
      </button>
    </form>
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
