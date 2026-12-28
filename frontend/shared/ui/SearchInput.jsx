import { useRef } from 'react';
import { Search, X } from 'lucide-react';
import styles from './SearchInput.module.css';

/**
 * SearchInput — search field with a clear button
 *
 * @param {string} placeholder — also the field's name for screen readers, unless `label` gives one
 * @param {(value: string) => void} onChange — called with '' by the clear button
 * @param {'ar'|'en'} [lang] — language of the clear button's name
 */
export default function SearchInput({ placeholder = 'بحث…', label, clearLabel, value, onChange, lang, ...field }) {
  const input = useRef(null);
  const english = (lang || document.documentElement.lang) === 'en';
  return (
    <div className={styles.box}>
      <Search size={16} strokeWidth={1.75} className={styles.glass} aria-hidden="true" />
      <input ref={input} dir="auto" type="search" autoComplete="off" {...field} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)}
        className={styles.input} aria-label={label ?? placeholder} />
      {value ? (
        <button type="button" onClick={() => { onChange(''); input.current?.focus(); }} className={styles.clear} aria-label={clearLabel ?? (english ? 'Clear search' : 'مسح البحث')}>
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
