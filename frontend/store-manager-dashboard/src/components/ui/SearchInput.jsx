import { useState, useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import styles from './SearchInput.module.css';

/**
 * SearchInput — search field with debounce and clear button
 *
 * @param {string} placeholder — Search placeholder
 * @param {function} [onSearch] — called with the value once typing pauses, only when it changed
 * @param {number} [debounceMs=300]
 * @param {string} [value] — controlled value (optional)
 * @param {function} [onChange] — controlled change handler (optional)
 * @param {'ar'|'en'} [lang] — active language for accessible labels
 */
export default function SearchInput({
  placeholder = 'بحث...',
  onSearch,
  debounceMs = 300,
  value: controlledValue,
  onChange: controlledOnChange,
  lang,
}) {
  const resolvedLang =
    lang || (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'ar');
  const isEn = resolvedLang === 'en';
  const isControlled = controlledValue !== undefined;
  const [internalValue, setInternalValue] = useState('');
  const value = isControlled ? controlledValue : internalValue;
  const searched = useRef(value);

  useEffect(() => {
    // Only a changed value is a search. A parent's new handler on each render is not.
    if (!onSearch || searched.current === value) return undefined;
    const timer = setTimeout(() => {
      searched.current = value;
      onSearch(value);
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [value, debounceMs, onSearch]);

  const handleChange = (e) => {
    const newVal = e.target.value;
    if (isControlled) {
      if (controlledOnChange) controlledOnChange(newVal);
    } else {
      setInternalValue(newVal);
    }
  };

  const handleClear = () => {
    if (isControlled) {
      if (controlledOnChange) controlledOnChange('');
    } else {
      setInternalValue('');
    }
    searched.current = '';
    if (onSearch) onSearch('');
  };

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
        onChange={handleChange}
        className={styles.input}
        aria-label={placeholder}
      />
      {value ? (
        <button
          type="button"
          onClick={handleClear}
          className={styles.clearBtn}
          aria-label={isEn ? 'Clear search' : 'مسح البحث'}
        >
          <X size={14} strokeWidth={1.8} />
        </button>
      ) : null}
    </div>
  );
}
