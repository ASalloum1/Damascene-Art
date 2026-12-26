import { X } from 'lucide-react';
import Button from './Button.jsx';
import DateRangePicker from './DateRangePicker.jsx';
import SearchInput from './SearchInput.jsx';
import SelectField from './SelectField.jsx';
import styles from './FilterBar.module.css';

/**
 * FilterBar — the search and the filters of a list, on one line over it. A filter that is not used says its name and
 * «الكل»; the button that clears them stands there only while one is used.
 *
 * @param {Array<{type: 'search'|'select'|'daterange', label, options?, value, onChange, placeholder?}>} filters
 * @param {function} [onReset]
 * @param {number} [activeCount] — how many are used
 * @param {React.ReactNode} [children] — more, at the end of the line
 */
export default function FilterBar({ filters = [], onReset, activeCount = 0, className = '', lang = 'ar', children }) {
  const english = lang === 'en';
  const all = english ? 'All' : 'الكل';
  return (
    <div className={`${styles.bar} ${className}`} role="search">
      {filters.map(({ type, label, value, onChange, options, placeholder }) => {
        if (type === 'search') {
          return <div key={label} className={styles.search}><SearchInput lang={lang} placeholder={placeholder || (english ? 'Search…' : 'بحث…')} value={value} onChange={onChange} /></div>;
        }
        if (type === 'daterange') {
          return <DateRangePicker key={label} label={label} startDate={value?.startDate} endDate={value?.endDate} onChange={onChange} />;
        }
        return (
          <div key={label} className={styles.choice} data-used={Boolean(value) || undefined}>
            <SelectField ariaLabel={label} options={options || []} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder || `${label}: ${all}`} />
          </div>
        );
      })}
      {onReset && activeCount > 0 ? (
        <Button variant="ghost" icon={X} onClick={onReset}
          aria-label={english ? `Clear filters (${activeCount} active)` : `مسح الفلاتر (النشطة: ${activeCount})`}>
          {english ? 'Clear filters' : 'مسح الفلاتر'}
        </Button>
      ) : null}
      {children}
    </div>
  );
}
