import { useRef } from 'react';
import { Search, X } from 'lucide-react';
import styles from './inventoryTable.module.css';

export default function StockSearch({ value, onChange, label, placeholder, clearLabel }) {
  const field = useRef(null);
  return (
    <div className={styles.searchField}>
      <Search size={15} aria-hidden="true" className={styles.searchIcon} />
      <input
        dir="auto"
        ref={field} type="search" aria-label={label} placeholder={placeholder}
        className={`${styles.searchInput} ${value ? styles.searchInputHasValue : ''}`}
        value={value} onChange={(event) => onChange(event.target.value)}
      />
      {value ? (
        <button type="button" aria-label={clearLabel} className={styles.searchClearBtn}
          onClick={() => { onChange(''); field.current?.focus(); }}>
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
