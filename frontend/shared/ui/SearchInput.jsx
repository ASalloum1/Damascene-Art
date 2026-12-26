import { Search, X } from 'lucide-react';
import styles from './SearchInput.module.css';

/**
 * SearchInput — search field with a clear button
 *
 * @param {string} placeholder — also the field's name for screen readers
 * @param {(value: string) => void} onChange — called with '' by the clear button
 * @param {'ar'|'en'} [lang] — language of the clear button's name
 */
export default function SearchInput({ placeholder = 'بحث…', value, onChange, lang }) {
  const english = (lang || document.documentElement.lang) === 'en';
  return (
    <div className={styles.box}>
      <Search size={16} strokeWidth={1.75} className={styles.glass} aria-hidden="true" />
      <input dir="auto" type="search" placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)}
        className={styles.input} aria-label={placeholder} />
      {value ? (
        <button type="button" onClick={() => onChange('')} className={styles.clear} aria-label={english ? 'Clear search' : 'مسح البحث'}>
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
