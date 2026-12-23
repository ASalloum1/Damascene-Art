import { Search, X } from 'lucide-react';
import styles from './SearchInput.module.css';

/**
 * SearchInput — search field with a clear button
 *
 * @param {string} placeholder — also the field's name for screen readers
 * @param {string} value
 * @param {(value: string) => void} onChange — called with '' by the clear button
 * @param {'ar'|'en'} [lang] — active language for accessible labels
 */
export default function SearchInput({ placeholder = 'بحث...', value, onChange, lang }) {
  const isEn = (lang || document.documentElement.lang) === 'en';

  return (
    <div className={styles.wrapper}>
      <Search
        size={16}
        strokeWidth={1.8}
        className={styles.searchIcon}
        aria-hidden="true"
      />
      <input
        dir="auto"
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={styles.input}
        aria-label={placeholder}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          className={styles.clearBtn}
          aria-label={isEn ? 'Clear search' : 'مسح البحث'}
        >
          <X size={14} strokeWidth={1.8} />
        </button>
      ) : null}
    </div>
  );
}
